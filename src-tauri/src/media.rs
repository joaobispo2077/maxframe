use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashSet,
    ffi::OsString,
    path::{Path, PathBuf},
    sync::atomic::AtomicBool,
    time::Duration,
};
use url::Url;

use crate::{process, tools::MediaTools};

const METADATA_TIMEOUT: Duration = Duration::from_secs(90);
const OUTDATED_MESSAGE: &str = "YouTube refused this video because yt-dlp is out of date. Update yt-dlp to the latest version (or set YT_DLP_PATH to a current binary) and try again.";
const METADATA_ERROR: &str = "Could not analyze this video right now. Please try again.";
const OUTPUT_MARKER: &str = "__MAXFRAME_OUTPUT__";

#[derive(Debug)]
pub(crate) struct MediaError {
    pub message: String,
    pub detail: Option<String>,
}

impl From<String> for MediaError {
    fn from(message: String) -> Self {
        Self {
            message,
            detail: None,
        }
    }
}

impl MediaError {
    fn tool(detail: String, fallback: &str) -> Self {
        let lower = detail.to_ascii_lowercase();
        let message = if lower.contains("sign in to confirm") && lower.contains("not a bot") {
            "YouTube requested sign-in verification. In Settings, choose a current YouTube cookies file, then retry."
        } else if lower.contains("not available on this app") {
            OUTDATED_MESSAGE
        } else {
            fallback
        };
        Self {
            message: message.to_owned(),
            detail: Some(detail.trim().chars().take(500).collect()),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct QualityOption {
    format_id: String,
    container: String,
    resolution_label: String,
    width: f64,
    height: f64,
    fps: f64,
    has_video: bool,
    has_audio: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    video_bitrate_kbps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    audio_bitrate_kbps: Option<f64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Analysis {
    url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    video_id: Option<String>,
    title: String,
    uploader: String,
    qualities: Vec<QualityOption>,
    #[serde(skip_serializing_if = "Option::is_none")]
    best_quality: Option<QualityOption>,
    audio_qualities: Vec<QualityOption>,
    #[serde(skip_serializing_if = "Option::is_none")]
    best_audio_quality: Option<QualityOption>,
}

#[derive(Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum OutputMode {
    Mp3,
    Mp4,
}

impl OutputMode {
    pub fn extension(&self) -> &'static str {
        match self {
            Self::Mp3 => "mp3",
            Self::Mp4 => "mp4",
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DownloadRequest {
    pub url: String,
    pub format_id: String,
    pub has_audio: bool,
    pub suggested_file_name: String,
    pub output_mode: OutputMode,
    pub output_dir: Option<PathBuf>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DownloadResult {
    pub output_path: PathBuf,
}

pub(crate) fn input_url(source: &str) -> Result<(Url, Option<String>), String> {
    let parsed = Url::parse(source.trim()).map_err(|_| "Invalid URL format.".to_owned())?;
    if !matches!(parsed.scheme(), "http" | "https")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
        || !matches!(
            parsed.host_str(),
            Some("youtube.com" | "www.youtube.com" | "m.youtube.com" | "youtu.be")
        )
    {
        return Err("Only YouTube URLs are supported.".to_owned());
    }

    let video_id = video_id(&parsed);
    #[cfg(all(feature = "desktop-test-fixtures", debug_assertions))]
    if let Some(fixture) = fixture_url(video_id.as_deref())? {
        return Ok((fixture, video_id));
    }

    let canonical = video_id
        .as_ref()
        .map(|id| {
            let mut watch = Url::parse("https://www.youtube.com/watch").expect("fixed valid URL");
            watch.query_pairs_mut().append_pair("v", id);
            watch
        })
        .unwrap_or(parsed);
    Ok((canonical, video_id))
}

fn video_id(url: &Url) -> Option<String> {
    let mut segments = url.path_segments()?.filter(|segment| !segment.is_empty());
    let candidate = if url.host_str() == Some("youtu.be") {
        segments.next()?.to_owned()
    } else if let Some((_, query_id)) = url
        .query_pairs()
        .find(|(key, value)| key == "v" && !value.is_empty())
    {
        query_id.into_owned()
    } else {
        segments.find(|segment| matches!(*segment, "shorts" | "embed" | "live"))?;
        segments.next()?.to_owned()
    };
    let id = candidate.trim();
    (id.len() == 11
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_')))
    .then(|| id.to_owned())
}

#[cfg(all(feature = "desktop-test-fixtures", debug_assertions))]
fn fixture_url(video_id: Option<&str>) -> Result<Option<Url>, String> {
    let path = match video_id {
        Some("Maxframe001") => "fast.m3u8",
        Some("Maxframe002") => "slow.m3u8",
        Some("Maxframe003") => "error.m3u8",
        _ => return Ok(None),
    };
    let value = std::env::var("MAXFRAME_TEST_MEDIA_ORIGIN")
        .map_err(|_| "Desktop fixture origin is missing.".to_owned())?;
    let mut origin =
        Url::parse(&value).map_err(|_| "Desktop fixture origin is invalid.".to_owned())?;
    let loopback = match origin.host() {
        Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
        _ => false,
    };
    if origin.scheme() != "http"
        || !loopback
        || origin.port().is_none()
        || origin.path() != "/"
        || origin.query().is_some()
        || origin.fragment().is_some()
        || !origin.username().is_empty()
        || origin.password().is_some()
    {
        return Err("Desktop fixtures require a local loopback HTTP origin.".to_owned());
    }
    origin.set_path(path);
    Ok(Some(origin))
}

pub(crate) fn analyze(
    tools: &MediaTools,
    submitted: String,
    url: &Url,
    video_id: Option<String>,
) -> Result<Analysis, MediaError> {
    if !tools.ytdlp.found {
        return Err(MediaError::tool(
            format!(
                "yt-dlp was not found at {}.",
                tools.ytdlp.executable.display()
            ),
            "yt-dlp was not found. Check the bundled yt-dlp or set YT_DLP_PATH.",
        ));
    }
    let mut arguments = ytdlp_base_args(url, tools);
    arguments.extend(options(&["-J", "--skip-download", "--", url.as_str()]));
    let captured = process::run(
        tools.ytdlp.executable.as_os_str(),
        &arguments,
        Some(METADATA_TIMEOUT),
        None,
        |_| {},
    )
    .and_then(process::Captured::require_success)
    .map_err(|detail| MediaError::tool(detail, METADATA_ERROR))?;
    parse_analysis(&captured.stdout, submitted, video_id)
        .map_err(|detail| MediaError::tool(detail, METADATA_ERROR))
}

fn parse_analysis(
    stdout: &str,
    submitted: String,
    video_id: Option<String>,
) -> Result<Analysis, String> {
    let payload: Value = serde_json::from_str(stdout)
        .map_err(|error| format!("yt-dlp returned invalid JSON: {error}"))?;
    let values = payload.get("formats").and_then(Value::as_array);
    let mut seen_video = HashSet::new();
    let mut seen_audio = HashSet::new();
    let mut video = Vec::new();
    let mut audio = Vec::new();
    for entry in values.into_iter().flatten() {
        let Some(row) = quality_row(entry) else {
            continue;
        };
        if row.has_video && seen_video.insert(row.format_id.clone()) {
            video.push(row);
        } else if !row.has_video && seen_audio.insert(row.format_id.clone()) {
            audio.push(row);
        }
    }
    video.sort_by(|left, right| {
        right
            .height
            .total_cmp(&left.height)
            .then(right.fps.total_cmp(&left.fps))
            .then(
                right
                    .video_bitrate_kbps
                    .unwrap_or_default()
                    .total_cmp(&left.video_bitrate_kbps.unwrap_or_default()),
            )
    });
    audio.sort_by(|left, right| {
        right
            .audio_bitrate_kbps
            .unwrap_or_default()
            .total_cmp(&left.audio_bitrate_kbps.unwrap_or_default())
    });
    Ok(Analysis {
        url: submitted,
        video_id,
        title: text(&payload, "title").unwrap_or_default().to_owned(),
        uploader: text(&payload, "uploader")
            .or_else(|| text(&payload, "channel"))
            .unwrap_or("Unknown Channel")
            .to_owned(),
        best_quality: video.first().cloned(),
        qualities: video,
        best_audio_quality: audio.first().cloned(),
        audio_qualities: audio,
    })
}

fn quality_row(entry: &Value) -> Option<QualityOption> {
    let format = entry.get("format_id")?;
    let format_id = match format {
        Value::String(value) => value.trim().to_owned(),
        Value::Number(value) => value.to_string(),
        _ => return None,
    };
    if !valid_format_id(&format_id) {
        return None;
    }
    let has_video = text(entry, "vcodec").is_some_and(|codec| codec != "none");
    let has_audio = text(entry, "acodec").is_some_and(|codec| codec != "none");
    if !has_video && !has_audio {
        return None;
    }
    let width = if has_video {
        number(entry, "width").unwrap_or_default()
    } else {
        0.0
    };
    let height = if has_video {
        number(entry, "height").unwrap_or_default()
    } else {
        0.0
    };
    Some(QualityOption {
        format_id,
        container: text(entry, "ext").unwrap_or("unknown").to_owned(),
        resolution_label: if has_video {
            resolution_label(height, text(entry, "format_note"))
        } else {
            "Audio-only".to_owned()
        },
        width,
        height,
        fps: if has_video {
            number(entry, "fps").unwrap_or(30.0)
        } else {
            0.0
        },
        has_video,
        has_audio,
        video_bitrate_kbps: if has_video {
            number(entry, "vbr").or_else(|| number(entry, "tbr"))
        } else {
            None
        },
        audio_bitrate_kbps: number(entry, "abr"),
    })
}

fn text<'a>(entry: &'a Value, key: &str) -> Option<&'a str> {
    entry.get(key)?.as_str().filter(|value| !value.is_empty())
}

fn number(entry: &Value, key: &str) -> Option<f64> {
    let value = entry.get(key)?;
    value
        .as_f64()
        .or_else(|| value.as_str()?.parse().ok())
        .filter(|number| number.is_finite() && *number >= 0.0)
}

fn resolution_label(height: f64, note: Option<&str>) -> String {
    let note = note.unwrap_or_default().trim();
    if let Some((pixels, rate)) = note.split_once(['p', 'P']) {
        if !pixels.is_empty()
            && pixels.bytes().all(|byte| byte.is_ascii_digit())
            && rate.bytes().all(|byte| byte.is_ascii_digit())
        {
            return note.to_owned();
        }
    }
    if height <= 0.0 {
        return "unknown".to_owned();
    }
    let bucket = [4320, 2160, 1440, 1080, 720, 480, 360, 240]
        .into_iter()
        .find(|value| height >= f64::from(*value));
    format!("{}p", bucket.map(f64::from).unwrap_or(height))
}

fn valid_format_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 100
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
}

pub(crate) fn suggested_file_name(request: &DownloadRequest) -> Result<&str, String> {
    let name = &request.suggested_file_name;
    if name.is_empty()
        || name.bytes().any(|byte| {
            byte.is_ascii_control()
                || matches!(
                    byte,
                    b'/' | b'\\' | b':' | b'<' | b'>' | b'"' | b'|' | b'?' | b'*'
                )
        })
        || matches!(name.as_str(), "." | "..")
    {
        return Err("Choose a valid download filename.".to_owned());
    }
    Ok(name)
}

pub(crate) fn download(
    tools: &MediaTools,
    request: &DownloadRequest,
    url: &Url,
    file_path: &Path,
    canceled: &AtomicBool,
    progress: impl Fn(&str) + Sync,
) -> Result<DownloadResult, MediaError> {
    let directory = file_path
        .parent()
        .filter(|path| path.is_absolute())
        .ok_or_else(|| "Choose an absolute output folder.".to_owned())?;
    let destination = directory
        .canonicalize()
        .map_err(|error| format!("Could not open the output folder: {error}"))?;
    let stem = file_path
        .file_stem()
        .and_then(|stem| stem.to_str())
        .filter(|stem| !stem.is_empty())
        .ok_or_else(|| "Choose a valid download filename.".to_owned())?;
    if !valid_format_id(&request.format_id) {
        return Err("Choose an available download format.".to_owned().into());
    }
    if !tools.ytdlp.found {
        return Err(
            "yt-dlp was not found. Check the bundled yt-dlp or set YT_DLP_PATH."
                .to_owned()
                .into(),
        );
    }
    let ffmpeg = crate::tools::ffmpeg_location(tools)?;
    // yt-dlp treats percent signs in the chosen destination as output template syntax.
    let template = format!(
        "{}.%(ext)s",
        directory.join(stem).to_string_lossy().replace('%', "%%")
    );
    let mut args = ytdlp_base_args(url, tools);
    args.extend(options(&[
        "--newline",
        "--progress",
        "--no-simulate",
        "--print",
        "after_move:__MAXFRAME_OUTPUT__%(filepath)s",
        "--ffmpeg-location",
    ]));
    args.push(ffmpeg.into());
    args.extend(options(&["-o", &template, "-f", &format_selector(request)]));
    match request.output_mode {
        OutputMode::Mp3 => args.extend(options(&["--extract-audio", "--audio-format", "mp3"])),
        OutputMode::Mp4 => args.extend(options(&[
            "-S",
            "vcodec:h264,acodec:aac",
            "--recode-video",
            "mp4",
            "--ppa",
            "VideoConvertor:-c:v copy -c:a aac -b:a 128k -movflags +faststart",
            "--merge-output-format",
            "mp4",
        ])),
    }
    args.extend(options(&["--", url.as_str()]));
    let output = process::run(
        tools.ytdlp.executable.as_os_str(),
        &args,
        None,
        Some(canceled),
        |line| {
            if !line.starts_with(OUTPUT_MARKER) {
                progress(line);
            }
        },
    )
    .and_then(process::Captured::require_success)
    .map_err(|detail| {
        if detail == process::CANCELED {
            MediaError::from(detail)
        } else {
            MediaError::tool(
                detail,
                "The download failed. Check your connection and try again.",
            )
        }
    })?;
    let verified = output
        .stdout
        .lines()
        .rev()
        .find_map(|line| line.strip_prefix(OUTPUT_MARKER))
        .map(PathBuf::from)
        .filter(|path| {
            path.parent()
                .and_then(|parent| parent.canonicalize().ok())
                .as_ref()
                == Some(&destination)
        })
        .filter(|path| {
            path.metadata()
                .is_ok_and(|metadata| metadata.is_file() && metadata.len() > 0)
        })
        .ok_or_else(|| {
            "Download finished but no output file was found next to the path you chose.".to_owned()
        })?;
    Ok(DownloadResult {
        output_path: verified,
    })
}

pub(crate) fn valid_cookies(path: &Path) -> bool {
    use std::io::{BufRead, BufReader, Read};
    if !path.is_absolute() || !path.is_file() {
        return false;
    }
    let Ok(file) = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(path)
    else {
        return false;
    };
    let mut header = String::new();
    BufReader::new(file.take(256))
        .read_line(&mut header)
        .is_ok()
        && matches!(
            header.trim(),
            "# Netscape HTTP Cookie File" | "# HTTP Cookie File"
        )
}

fn ytdlp_base_args(url: &Url, tools: &MediaTools) -> Vec<OsString> {
    media_args(url, tools.cookies.clone().map(PathBuf::into_os_string))
}

fn media_args(url: &Url, cookies: Option<OsString>) -> Vec<OsString> {
    let mut args = options(&[
        "--ignore-config",
        "--no-warnings",
        "--no-playlist",
        "--js-runtimes",
        "node",
        "--encoding",
        "UTF-8",
        "--compat-options",
        "no-certifi",
    ]);
    if cfg!(feature = "portable") {
        args.push("--no-cache-dir".into());
    }
    if url.scheme() == "https"
        && matches!(
            url.host_str(),
            Some("www.youtube.com" | "youtube.com" | "m.youtube.com" | "youtu.be")
        )
    {
        if let Some(file) = cookies.filter(|value| !value.is_empty()) {
            let path = Path::new(&file);
            if valid_cookies(path) {
                args.push("--cookies".into());
                args.push(file);
            }
        }
    }
    args
}

fn options(values: &[&str]) -> Vec<OsString> {
    values.iter().map(OsString::from).collect()
}

fn format_selector(request: &DownloadRequest) -> String {
    if request.output_mode == OutputMode::Mp3 {
        return "bestaudio/best".to_owned();
    }
    if request.has_audio {
        return request.format_id.clone();
    }
    format!("{0}+ba[acodec^=mp4a]/{0}+ba/best", request.format_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cookies_require_explicit_local_file_and_youtube_https() {
        let url = Url::parse("https://www.youtube.com/watch?v=FOqxuzEr4R4").unwrap();
        let anonymous = media_args(&url, None);
        assert!(!anonymous.iter().any(|arg| arg == "--cookies"));
        let directory = std::env::current_dir().unwrap();
        for invalid in [
            OsString::new(),
            "relative.txt".into(),
            directory
                .join("missing-maxframe-test-cookies.txt")
                .into_os_string(),
            directory.into_os_string(),
        ] {
            assert_eq!(media_args(&url, Some(invalid)), anonymous);
        }
        let path =
            std::env::temp_dir().join(format!("maxframe-cookies-{}.txt", std::process::id()));
        let mut fixture_file = std::fs::File::create_new(&path).unwrap();
        use std::io::Write;
        writeln!(fixture_file, "invalid").unwrap();
        assert!(!valid_cookies(&path));
        fixture_file.set_len(0).unwrap();
        use std::io::Seek;
        fixture_file.rewind().unwrap();
        writeln!(fixture_file, "# Netscape HTTP Cookie File").unwrap();
        drop(fixture_file);
        let file = path.clone().into_os_string();
        assert!(media_args(&url, Some(file.clone())).ends_with(&["--cookies".into(), file.clone()]));
        let fixture = Url::parse("http://127.0.0.1/test").unwrap();
        assert_eq!(media_args(&fixture, Some(file)), media_args(&fixture, None));
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn distinguishes_youtube_verification_from_network_errors() {
        for apostrophe in ["'", "’"] {
            let detail =
                format!("ERROR: [youtube] Sign in to confirm you{apostrophe}re not a bot.");
            let error = MediaError::tool(detail.clone(), METADATA_ERROR);
            assert!(error.message.contains("sign-in verification"));
            assert_eq!(error.detail, Some(detail));
        }
        assert_eq!(
            MediaError::tool("timeout".into(), METADATA_ERROR).message,
            METADATA_ERROR
        );
    }

    #[test]
    fn canonicalizes_youtube_links_and_rejects_other_hosts() {
        let (parsed, id) = input_url("https://youtu.be/abcdefghijk?t=4").unwrap();
        assert_eq!(
            parsed.as_str(),
            "https://www.youtube.com/watch?v=abcdefghijk"
        );
        assert_eq!(id.as_deref(), Some("abcdefghijk"));
        assert!(input_url("https://example.com/watch?v=abcdefghijk").is_err());
        assert!(input_url("https://user@www.youtube.com/watch?v=abcdefghijk").is_err());
    }

    #[test]
    fn separates_and_ranks_the_real_format_rows() {
        let analysis = parse_analysis(
            r#"{"title":"Video","channel":"Channel","formats":[
                {"format_id":"low","height":360,"vcodec":"avc1","acodec":"none","ext":"mp4"},
                {"format_id":"high","height":720,"vcodec":"avc1","acodec":"mp4a","ext":"mp4"},
                {"format_id":"audio","abr":128,"vcodec":"none","acodec":"mp4a","ext":"m4a"}]}"#,
            "https://youtu.be/abcdefghijk".to_owned(),
            Some("abcdefghijk".to_owned()),
        )
        .unwrap();
        assert_eq!(analysis.best_quality.unwrap().format_id, "high");
        assert_eq!(analysis.best_audio_quality.unwrap().format_id, "audio");
        assert_eq!(analysis.qualities.len(), 2);
    }

    #[test]
    fn preserves_social_video_and_best_audio_selectors() {
        let mut request = DownloadRequest {
            url: "https://youtu.be/abcdefghijk".to_owned(),
            format_id: "137".to_owned(),
            has_audio: false,
            suggested_file_name: "video.mp4".to_owned(),
            output_mode: OutputMode::Mp4,
            output_dir: None,
        };
        assert_eq!(
            format_selector(&request),
            "137+ba[acodec^=mp4a]/137+ba/best"
        );
        request.output_mode = OutputMode::Mp3;
        assert_eq!(format_selector(&request), "bestaudio/best");
        request.suggested_file_name = "../video.mp3".to_owned();
        assert!(suggested_file_name(&request).is_err());
    }
}
