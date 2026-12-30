use crate::tools::Tool;
use reqwest::{blocking::Client, redirect::Policy};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

const LATEST: &str = "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest";
const NETWORK: &str = "error-network";
const CHECKSUM: &str = "error-checksum";
const WRITE: &str = "error-write";
const MAX_FILE: u64 = 100 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Status,
    Check,
    Install,
    Dismiss,
}

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    version: Option<String>,
    current: Option<String>,
    bundled: Option<String>,
    latest: Option<String>,
    phase: &'static str,
    source: &'static str,
    update_allowed: bool,
    show_launch_disclosure: bool,
    manual_check_enabled: bool,
}

pub struct Updater {
    dir: PathBuf,
    active: Mutex<Tool>,
    view: Mutex<View>,
}

fn version(s: &str) -> Option<Vec<u32>> {
    let parts: Vec<_> = s.split('.').collect();
    if !(3..=4).contains(&parts.len())
        || parts[0].len() != 4
        || parts[1].len() != 2
        || parts[2].len() != 2
        || parts
            .iter()
            .any(|p| p.is_empty() || !p.bytes().all(|c| c.is_ascii_digit()))
    {
        return None;
    }
    let numbers: Vec<u32> = parts
        .iter()
        .map(|p| p.parse().ok())
        .collect::<Option<_>>()?;
    ((1..=12).contains(&numbers[1]) && (1..=31).contains(&numbers[2])).then_some(numbers)
}

fn client() -> Result<Client, &'static str> {
    Client::builder()
        .user_agent("Maxframe-yt-dlp-updater")
        .timeout(Duration::from_secs(10))
        .https_only(true)
        .redirect(Policy::custom(|attempt| {
            if attempt.previous().len() < 4
                && matches!(
                    attempt.url().host_str(),
                    Some(
                        "github.com"
                            | "release-assets.githubusercontent.com"
                            | "objects.githubusercontent.com"
                    )
                )
            {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
        .build()
        .map_err(|_| NETWORK)
}

fn fetch(client: &Client, url: &str, limit: u64) -> Result<Vec<u8>, &'static str> {
    let response = client.get(url).send().map_err(|_| NETWORK)?;
    if !response.status().is_success() {
        return Err(NETWORK);
    }
    let mut data = Vec::new();
    response
        .take(limit + 1)
        .read_to_end(&mut data)
        .map_err(|_| NETWORK)?;
    if data.len() as u64 > limit {
        return Err(NETWORK);
    }
    Ok(data)
}

fn latest() -> Result<String, &'static str> {
    let json: serde_json::Value =
        serde_json::from_slice(&fetch(&client()?, LATEST, 1024 * 1024)?).map_err(|_| NETWORK)?;
    let tag = json["tag_name"].as_str().ok_or(NETWORK)?;
    if json["draft"] != false || json["prerelease"] != false || version(tag).is_none() {
        return Err(NETWORK);
    }
    Ok(tag.into())
}

fn checksum(sums: &str) -> Result<String, &'static str> {
    let mut matches = sums.lines().filter_map(|l| {
        let mut parts = l.split_whitespace();
        let hash = parts.next()?;
        (matches!(parts.next(), Some("yt-dlp.exe" | "*yt-dlp.exe")) && parts.next().is_none())
            .then_some(hash)
    });
    let hash = matches.next().ok_or(CHECKSUM)?;
    if matches.next().is_some() || hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit())
    {
        return Err(CHECKSUM);
    }
    Ok(hash.to_ascii_lowercase())
}

fn save(path: &Path, bytes: &[u8]) -> Result<(), &'static str> {
    let mut tmp =
        tempfile::NamedTempFile::new_in(path.parent().ok_or(WRITE)?).map_err(|_| WRITE)?;
    tmp.write_all(bytes).map_err(|_| WRITE)?;
    tmp.as_file().sync_all().map_err(|_| WRITE)?;
    tmp.persist(path).map_err(|_| WRITE)?;
    Ok(())
}

fn digest(data: &[u8]) -> String {
    use std::fmt::Write;
    Sha256::digest(data)
        .iter()
        .fold(String::with_capacity(64), |mut s, b| {
            write!(s, "{b:02x}").unwrap();
            s
        })
}

fn verified(dir: &Path, hash: &str) -> Option<Tool> {
    if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let executable = dir.join(hash).join("yt-dlp.exe");
    if fs::metadata(&executable).ok()?.len() > MAX_FILE {
        return None;
    }
    let bytes = fs::read(&executable).ok()?;
    if !bytes.starts_with(b"MZ") || digest(&bytes) != hash {
        return None;
    }
    Some(Tool {
        executable,
        found: true,
    })
}

fn install(dir: &Path, tag: &str) -> Result<Tool, &'static str> {
    version(tag).ok_or(CHECKSUM)?;
    let base = format!("https://github.com/yt-dlp/yt-dlp/releases/download/{tag}");
    let client = client()?;
    let sums = fetch(&client, &format!("{base}/SHA2-256SUMS"), 1024 * 1024)?;
    let hash = checksum(std::str::from_utf8(&sums).map_err(|_| CHECKSUM)?)?;
    let bytes = fetch(&client, &format!("{base}/yt-dlp.exe"), MAX_FILE)?;
    if !bytes.starts_with(b"MZ") || digest(&bytes) != hash {
        return Err(CHECKSUM);
    }
    let folder = dir.join(&hash);
    fs::create_dir_all(&folder).map_err(|_| WRITE)?;
    save(&folder.join("yt-dlp.exe"), &bytes)?;
    let tool = verified(dir, &hash).ok_or(CHECKSUM)?;
    if tool.version("--version").as_deref() != Ok(tag) {
        return Err(CHECKSUM);
    }
    save(&dir.join("active.sha256"), hash.as_bytes())?;
    Ok(tool)
}

impl Updater {
    pub fn new(profile: &Path, mut tool: Tool) -> Self {
        let dir = profile.join("yt-dlp-updates");
        let mut source = if std::env::var_os("YT_DLP_PATH").is_some_and(|p| !p.is_empty()) {
            "env"
        } else if tool
            .executable
            .parent()
            .and_then(|p| p.file_name())
            .is_some_and(|n| n == "media" || n == "binaries")
            || cfg!(feature = "portable")
        {
            "bundled"
        } else {
            "path"
        };
        let allowed = cfg!(windows)
            && source == "bundled"
            && !cfg!(feature = "desktop-test-fixtures")
            && !["MAXFRAME_E2E", "MAXFRAME_CI_SMOKE", "CI"]
                .iter()
                .any(|k| matches!(std::env::var(*k).as_deref(), Ok("1" | "true")));
        let mut view = View {
            phase: "idle",
            update_allowed: allowed,
            show_launch_disclosure: allowed,
            ..View::default()
        };
        if allowed && dir.join("active.sha256").exists() {
            view.bundled = tool.version("--version").ok();
            let candidate = fs::read_to_string(dir.join("active.sha256"))
                .ok()
                .and_then(|hash| verified(&dir, &hash));
            if let Some(updated) = candidate {
                let installed = updated
                    .version("--version")
                    .ok()
                    .as_deref()
                    .and_then(version);
                if installed.is_some() && installed > view.bundled.as_deref().and_then(version) {
                    tool = updated;
                    source = "updated";
                } else if installed.is_none() {
                    view.phase = "fallback";
                }
            } else {
                view.phase = "fallback";
            }
        }
        view.source = source;
        Self {
            dir,
            active: Mutex::new(tool),
            view: Mutex::new(view),
        }
    }

    pub fn active(&self) -> Tool {
        self.active
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub fn run(&self, action: Action) -> View {
        let mut view = self.view.lock().unwrap_or_else(|e| e.into_inner());
        if view.version.is_none() {
            view.version = self.active().version("--version").ok();
            view.current = view.version.clone();
            if view.source == "bundled" {
                view.bundled = view.version.clone();
            }
        }
        if !view.update_allowed || matches!(action, Action::Status) {
            return view.clone();
        }
        if matches!(action, Action::Dismiss) {
            view.phase = "idle";
            return view.clone();
        }
        let install_requested = matches!(action, Action::Install);
        if view.phase == "fallback" && !install_requested {
            return view.clone();
        }
        let Ok(tag) = latest() else {
            view.phase = if install_requested {
                NETWORK
            } else {
                "check-failed"
            };
            return view.clone();
        };
        view.latest = Some(tag.clone());
        if version(&tag) <= view.current.as_deref().and_then(version) {
            view.phase = if install_requested {
                "up-to-date"
            } else {
                "idle"
            };
        } else if !install_requested {
            view.phase = "outdated";
        } else {
            match install(&self.dir, &tag) {
                Ok(tool) => {
                    *self.active.lock().unwrap_or_else(|e| e.into_inner()) = tool;
                    view.source = "updated";
                    view.version = Some(tag.clone());
                    view.current = Some(tag);
                    view.phase = "success";
                }
                Err(phase) => view.phase = phase,
            }
        }
        view.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_stable_tags_and_exact_checksum_entries() {
        assert!(version("2026.12.01") > version("2026.01.01"));
        assert!(version("../../not-a-tag").is_none());
        assert!(version("2026.00.10").is_none());
        let hash = "a".repeat(64);
        let line = format!("{hash}  yt-dlp.exe");
        assert_eq!(checksum(&line).unwrap(), hash);
        assert!(checksum(&format!("{line}\n{line}")).is_err());
        assert!(checksum(&format!("{line}.old")).is_err());
    }
    #[test]
    fn rejects_tampered_updates_before_execution() {
        let dir = tempfile::tempdir().unwrap();
        let bytes = b"MZfixture";
        let hash = digest(bytes);
        let folder = dir.path().join(&hash);
        fs::create_dir(&folder).unwrap();
        let path = folder.join("yt-dlp.exe");
        save(&path, bytes).unwrap();
        assert!(verified(dir.path(), &hash).is_some());
        save(&path, b"MZchanged").unwrap();
        assert!(verified(dir.path(), &hash).is_none());
        assert!(verified(dir.path(), "..").is_none());
    }
}
