use std::{
    env,
    ffi::{OsStr, OsString},
    path::{Path, PathBuf},
    time::Duration,
};

use crate::process;

pub(crate) const VERSION_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Clone, PartialEq, Eq)]
pub(crate) enum CookieSource {
    Anonymous,
    Vivaldi,
    Firefox,
    File(PathBuf),
}

#[derive(Clone)]
pub(crate) struct MediaTools {
    pub analysis: std::sync::Arc<std::sync::Mutex<Option<crate::media::RecentAnalysis>>>,
    pub cookies: CookieSource,
    pub ytdlp: Tool,
    pub ffmpeg: Tool,
}

#[derive(Clone)]
pub(crate) struct Tool {
    pub executable: PathBuf,
    pub found: bool,
}

impl MediaTools {
    pub fn resolve(resource_dir: &Path) -> Result<Self, String> {
        let bundled = bundled_dir(resource_dir)?;
        Ok(Self {
            analysis: Default::default(),
            cookies: CookieSource::Anonymous,
            ytdlp: resolve_tool("yt-dlp", "YT_DLP_PATH", &bundled),
            ffmpeg: resolve_tool("ffmpeg", "FFMPEG_PATH", &bundled),
        })
    }
}

impl Tool {
    pub fn version(&self, flag: &str) -> Result<String, String> {
        if !self.found {
            return Err(format!("{} was not found.", self.executable.display()));
        }
        let output = process::run(
            self.executable.as_os_str(),
            &[OsString::from(flag)],
            Some(VERSION_TIMEOUT),
            None,
            None,
            |_| {},
        )?
        .require_success()?;
        output
            .stdout
            .lines()
            .find(|line| !line.trim().is_empty())
            .map(str::to_owned)
            .ok_or_else(|| "The media tool did not report its version.".to_owned())
    }
}

fn resolve_tool(name: &str, override_name: &str, bundled: &Path) -> Tool {
    let filename = executable_name(name);

    if let Some(requested) = env::var_os(override_name).filter(|value| !value.is_empty()) {
        return resolve_path(requested);
    }

    let shipped = bundled.join(&filename);
    if shipped.is_file() || cfg!(feature = "portable") {
        return Tool {
            found: shipped.is_file(),
            executable: shipped,
        };
    }

    #[cfg(all(debug_assertions, not(feature = "portable")))]
    {
        let development = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("binaries")
            .join(&filename);
        if development.is_file() {
            return Tool {
                executable: development,
                found: true,
            };
        }
    }

    resolve_path(filename)
}

fn resolve_path(name: OsString) -> Tool {
    let path = PathBuf::from(&name);
    if path.components().count() > 1 || path.is_absolute() {
        let absolute = path.canonicalize().unwrap_or(path);
        return Tool {
            found: absolute.is_file(),
            executable: absolute,
        };
    }
    let discovered = env::var_os("PATH").and_then(|search| {
        env::split_paths(&search)
            .filter(|path| path.is_absolute())
            .map(|path| path.join(&name))
            .find(|path| path.is_file())
    });
    Tool {
        found: discovered.is_some(),
        executable: discovered.unwrap_or(path),
    }
}

fn executable_name(stem: &str) -> OsString {
    if cfg!(windows) {
        format!("{stem}.exe").into()
    } else {
        stem.into()
    }
}

pub(crate) fn current_exe_dir() -> Result<PathBuf, String> {
    env::current_exe()
        .map_err(|error| error.to_string())?
        .parent()
        .map(Path::to_owned)
        .ok_or_else(|| "Could not resolve the Maxframe executable directory.".to_owned())
}

#[cfg(feature = "portable")]
pub(crate) fn portable_data_dir() -> Result<PathBuf, String> {
    Ok(current_exe_dir()?.join("MaxframeData"))
}

#[cfg(not(feature = "portable"))]
fn bundled_dir(resource_dir: &Path) -> Result<PathBuf, String> {
    Ok(resource_dir.join("media"))
}

#[cfg(feature = "portable")]
fn bundled_dir(_resource_dir: &Path) -> Result<PathBuf, String> {
    use std::fs;
    const TOOLS: [(&str, &[u8]); 2] = [
        ("yt-dlp.exe", include_bytes!("../binaries/yt-dlp.exe")),
        ("ffmpeg.exe", include_bytes!("../binaries/ffmpeg.exe")),
    ];

    let path = portable_data_dir()?
        .join("media")
        .join(env!("CARGO_PKG_VERSION"));
    fs::create_dir_all(&path)
        .map_err(|error| format!("Could not create {}: {error}", path.display()))?;
    for (name, bytes) in TOOLS {
        extract_tool(&path.join(name), bytes)?;
    }
    Ok(path)
}

#[cfg(feature = "portable")]
fn extract_tool(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::{
        fs::File,
        io::{Read, Write},
    };

    if let Ok(mut existing) = File::open(path) {
        let mut buffer = [0; 64 * 1024];
        let same_contents = existing
            .metadata()
            .is_ok_and(|metadata| metadata.len() == bytes.len() as u64)
            && bytes.chunks(buffer.len()).all(|chunk| {
                let target = &mut buffer[..chunk.len()];
                existing.read_exact(target).is_ok() && target == chunk
            });
        if same_contents {
            return Ok(());
        }
    }

    let folder = path
        .parent()
        .ok_or_else(|| "Missing portable media folder.".to_owned())?;
    let mut temporary = tempfile::NamedTempFile::new_in(folder)
        .map_err(|error| format!("Could not stage {}: {error}", path.display()))?;
    temporary
        .write_all(bytes)
        .and_then(|()| temporary.as_file().sync_all())
        .map_err(|error| format!("Could not extract {}: {error}", path.display()))?;
    temporary
        .persist(path)
        .map_err(|error| format!("Could not finalize {}: {error}", path.display()))?;
    Ok(())
}

pub(crate) fn verify_bundled_media() -> Result<(), String> {
    let directory = bundled_dir(&current_exe_dir()?)?;
    for (name, flag, expected_output) in [
        ("yt-dlp", "--version", ExpectedVersion::Ytdlp),
        ("ffmpeg", "-version", ExpectedVersion::Ffmpeg),
    ] {
        let path = directory.join(executable_name(name));
        let tool = Tool {
            found: path.is_file(),
            executable: path,
        };
        let version = tool.version(flag)?;
        if !expected_output.matches(&version) {
            return Err(format!("Unexpected {name} version output: {version}"));
        }
        println!("{name} {version}");
    }
    Ok(())
}

enum ExpectedVersion {
    Ytdlp,
    Ffmpeg,
}

impl ExpectedVersion {
    fn matches(&self, version: &str) -> bool {
        match self {
            Self::Ytdlp => version.starts_with(|character: char| character.is_ascii_digit()),
            Self::Ffmpeg => version.starts_with("ffmpeg version "),
        }
    }
}

pub(crate) fn ffmpeg_location(tools: &MediaTools) -> Result<&OsStr, String> {
    tools.ffmpeg.version("-version").map_err(|_| {
        "FFmpeg is required for this download. Check the bundled FFmpeg or set FFMPEG_PATH."
            .to_owned()
    })?;
    Ok(tools.ffmpeg.executable.as_os_str())
}
