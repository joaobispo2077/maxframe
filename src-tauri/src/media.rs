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

use crate::{
    process,
    tools::{CookieSource, MediaTools},
};

const METADATA_TIMEOUT: Duration = Duration::from_secs(90);
const OUTDATED_MESSAGE: &str = "YouTube refused this video because yt-dlp is out of date. Update yt-dlp to the latest version (or set YT_DLP_PATH to a current binary) and try again.";
const METADATA_ERROR: &str = "Could not analyze this video right now. Please try again.";
const OUTPUT_MARKER: &str = "__MAXFRAME_OUTPUT__";

fn retry_media<T>(
    args: &[OsString],
    mut attempt: impl FnMut() -> Result<T, String>,
    mut wait: impl FnMut(Duration) -> Result<(), String>,
) -> Result<T, String> {
    for seconds in [5, 20] {
        match attempt() {
            Err(message) if retryable(&message, args) => wait(Duration::from_secs(seconds))?,
            result => return result,
        }
    }
    attempt()
}

fn verification_prompt(lower: &str) -> bool {
    lower.contains("sign in to confirm") && lower.contains("not a bot")
}

fn retryable(message: &str, args: &[OsString]) -> bool {
    let lower = message.to_ascii_lowercase();
    if verification_prompt(&lower) {
        return RecentAnalysis::cookie_source(args) == CookieSource::Anonymous;
    }
    [
        "timed out",
        "connection reset",
        "temporarily unavailable",
        "http error 500",
        "http error 502",
        "http error 503",
        "http error 504",
        "remote end closed connection",
    ]
    .iter()
    .any(|reason| lower.contains(reason))
}

fn wait_for_retry(delay: Duration, canceled: &AtomicBool) -> Result<(), String> {
    let end = std::time::Instant::now() + delay;
    loop {
        if canceled.load(std::sync::atomic::Ordering::Acquire) {
            return Err(process::CANCELED.to_owned());
        }
        let remaining = end.saturating_duration_since(std::time::Instant::now());
        if remaining.is_zero() {
            return Ok(());
        }
        std::thread::sleep(remaining.min(Duration::from_millis(100)));
    }
}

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
        Self::request(detail, fallback, &[])
    }

    fn request(detail: String, fallback: &str, args: &[OsString]) -> Self {
        let lower = detail.to_ascii_lowercase();
        let source = RecentAnalysis::cookie_source(args);
        let vivaldi = source == CookieSource::Vivaldi;
        let message = if source == CookieSource::Firefox && verification_prompt(&lower) {
            "YouTube requested verification with Firefox. Check the YouTube session in the active Firefox profile."
        } else if source == CookieSource::Firefox && lower.contains("cookie") {
            "Could not read the Firefox session. Open YouTube in Firefox and check your profile, then retry."
        } else if vivaldi && lower.contains("could not copy") && lower.contains("cookie database") {
            "Close all Vivaldi windows and background processes, then retry. Vivaldi has locked its cookie database."
        } else if vivaldi && lower.contains("decrypt") {
            "Windows could not unlock the Vivaldi session. Run Maxframe under the same Windows account as Vivaldi."
        } else if vivaldi && verification_prompt(&lower) {
            "YouTube requested sign-in verification with Vivaldi. Check YouTube in Vivaldi, close the browser, then retry."
        } else if verification_prompt(&lower) {
            if args.iter().any(|arg| arg == "--cookies") {
                "YouTube requested sign-in verification even with the selected cookies file. Check your YouTube session and select a fresh file in Settings."
            } else {
                "YouTube requested sign-in verification for anonymous access. Automatic retries ended. Try again later."
            }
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
    #[serde(skip_serializing_if = "Option::is_none")]
    download_bytes: Option<f64>,
    estimated_size: bool,
    #[serde(skip)]
    aac: bool,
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

// Keep signed stream URLs in memory only, for one immediate download.
pub(crate) struct RecentAnalysis {
    url: Url,
    cookies: CookieSource,
    when: std::time::Instant,
    json: String,
}

impl RecentAnalysis {
    fn cookie_source(args: &[OsString]) -> CookieSource {
        if let Some(pair) = args
            .windows(2)
            .find(|pair| pair[0] == "--cookies-from-browser")
        {
            if pair[1] == "firefox" {
                return CookieSource::Firefox;
            }
            if pair[1] == "vivaldi" {
                return CookieSource::Vivaldi;
            }
        }
        args.windows(2)
            .find(|pair| pair[0] == "--cookies")
            .map(|pair| CookieSource::File(PathBuf::from(&pair[1])))
            .unwrap_or(CookieSource::Anonymous)
    }

    fn matches(&self, url: &Url, cookies: &CookieSource) -> bool {
        self.url == *url
            && &self.cookies == cookies
            && self.when.elapsed() < Duration::from_secs(300)
    }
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
    let captured = retry_media(
        &arguments,
        || {
            process::run(
                tools.ytdlp.executable.as_os_str(),
                &arguments,
                Some(METADATA_TIMEOUT),
                None,
                None,
                |_| {},
            )
            .and_then(process::Captured::require_success)
        },
        |delay| {
            std::thread::sleep(delay);
            Ok(())
        },
    )
    .map_err(|detail| MediaError::request(detail, METADATA_ERROR, &arguments))?;
    let analysis = parse_analysis(&captured.stdout, submitted, video_id)
        .map_err(|detail| MediaError::tool(detail, METADATA_ERROR))?;
    if url.scheme() == "https" && captured.stdout.len() <= 8 * 1024 * 1024 {
        *tools.analysis.lock().unwrap_or_else(|e| e.into_inner()) = Some(RecentAnalysis {
            url: url.clone(),
            cookies: RecentAnalysis::cookie_source(&arguments),
            when: std::time::Instant::now(),
            json: captured.stdout,
        });
    }
    Ok(analysis)
}

fn parse_analysis(
    stdout: &str,
    submitted: String,
    video_id: Option<String>,
) -> Result<Analysis, String> {
    let payload: Value = serde_json::from_str(stdout)
        .map_err(|error| format!("yt-dlp returned invalid JSON: {error}"))?;
    let values = payload.get("formats").and_then(Value::as_array);
    let duration = number(&payload, "duration").filter(|d| *d > 0.0);
    let mut seen_video = HashSet::new();
    let mut seen_audio = HashSet::new();
    let mut video = Vec::new();
    let mut audio = Vec::new();
    for entry in values.into_iter().flatten() {
        let Some(row) = quality_row(entry, duration) else {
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
    // Match the AAC preference of the MP4 merge selector.
    let companion = audio.iter().find(|a| a.aac).or_else(|| audio.first());
    for row in video.iter_mut().filter(|row| !row.has_audio) {
        row.download_bytes = row
            .download_bytes
            .zip(companion.and_then(|a| a.download_bytes))
            .map(|(video, audio)| video + audio);
        row.estimated_size = true;
    }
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

fn stream_size(
    entry: &Value,
    duration: Option<f64>,
    video: bool,
    audio: bool,
) -> (Option<f64>, bool) {
    let positive = |key| number(entry, key).filter(|value| *value > 0.0);
    if let Some(bytes) = positive("filesize") {
        return (Some(bytes), false);
    }
    let estimate = positive("filesize_approx").or_else(|| {
        let rate = positive("tbr").or_else(|| match (video, audio) {
            (true, true) => Some(positive("vbr")? + positive("abr")?),
            (true, false) => positive("vbr"),
            _ => positive("abr"),
        })?;
        Some((rate * 125.0 * duration?).round())
    });
    (estimate, true)
}

fn quality_row(entry: &Value, duration: Option<f64>) -> Option<QualityOption> {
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
    let (download_bytes, estimated_size) = stream_size(entry, duration, has_video, has_audio);
    Some(QualityOption {
        download_bytes,
        estimated_size,
        aac: text(entry, "acodec").is_some_and(|c| c.starts_with("mp4a")),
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
        audio_bitrate_kbps: number(entry, "abr").filter(|n| *n > 0.0),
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
    let info = tools
        .analysis
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take_if(|entry| entry.matches(url, &RecentAnalysis::cookie_source(&args)));
    if info.is_some() {
        args.extend(options(&["--load-info-json", "-"]));
    } else {
        args.extend(options(&["--", url.as_str()]));
    }
    let output = retry_media(
        &args,
        || {
            process::run(
                tools.ytdlp.executable.as_os_str(),
                &args,
                None,
                Some(canceled),
                info.as_ref().map(|entry| entry.json.as_str()),
                |line| {
                    if !line.starts_with(OUTPUT_MARKER) {
                        progress(line);
                    }
                },
            )
            .and_then(process::Captured::require_success)
        },
        |delay| wait_for_retry(delay, canceled),
    )
    .map_err(|detail| {
        if detail == process::CANCELED {
            MediaError::from(detail)
        } else {
            MediaError::request(
                detail,
                "The download failed. Check your connection and try again.",
                &args,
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
    media_args(url, &tools.cookies)
}

fn media_args(url: &Url, cookies: &CookieSource) -> Vec<OsString> {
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
        if *cookies == CookieSource::Firefox {
            args.extend(options(&["--cookies-from-browser", "firefox"]));
        } else if *cookies == CookieSource::Vivaldi {
            args.extend(options(&["--cookies-from-browser", "vivaldi"]));
        } else if let CookieSource::File(file) = cookies {
            let path = Path::new(&file);
            if valid_cookies(path) {
                args.push("--cookies".into());
                args.push(file.as_os_str().to_owned());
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
        return format!("{}[acodec!=none]/bestaudio/best", request.format_id);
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
    fn intermittent_anonymous_prompt_retries_twice_without_changing_credentials() {
        let prompt = "ERROR: [youtube] Sign in to confirm you’re not a bot";
        let mut calls = 0;
        let mut waits = Vec::new();
        let result = retry_media::<()>(
            &[],
            || {
                calls += 1;
                Err(prompt.into())
            },
            |delay| {
                waits.push(delay.as_secs());
                Ok(())
            },
        );
        assert_eq!(result, Err(prompt.into()));
        assert_eq!(calls, 3);
        assert_eq!(waits, [5, 20]);
        assert!(!retryable(prompt, &options(&["--cookies", "private.txt"])));
        assert!(!retryable("Sign in to confirm your age", &[]));
    }

    #[test]
    fn bounded_retries_respect_cancellation_and_permanent_errors() {
        let mut waits = Vec::new();
        let mut calls = 0;
        let result = retry_media(
            &[],
            || {
                calls += 1;
                if calls < 3 {
                    Err("HTTP Error 503".into())
                } else {
                    Ok(42)
                }
            },
            |d| {
                waits.push(d.as_secs());
                Ok(())
            },
        );
        assert_eq!(result, Ok(42));
        assert_eq!(waits, [5, 20]);
        let stopped = AtomicBool::new(true);
        assert_eq!(
            retry_media::<()>(
                &[],
                || Err("timed out".into()),
                |d| wait_for_retry(d, &stopped)
            ),
            Err(process::CANCELED.into())
        );
        for permanent in [
            "Choose an absolute output folder.",
            process::CANCELED,
            "Sign in to confirm",
            "HTTP Error 404",
        ] {
            assert!(!retryable(permanent, &[]));
        }
    }

    #[test]
    fn firefox_is_distinct_from_vivaldi_and_scoped_to_youtube() {
        let url = Url::parse("https://www.youtube.com/watch?v=Qx5vwgJ2-zI").unwrap();
        let args = media_args(&url, &CookieSource::Firefox);
        assert!(args.ends_with(&options(&["--cookies-from-browser", "firefox"])));
        assert!(RecentAnalysis::cookie_source(&args) == CookieSource::Firefox);
        assert!(!retryable("Sign in to confirm you're not a bot", &args));
        let local = Url::parse("http://127.0.0.1/test").unwrap();
        assert_eq!(
            media_args(&local, &CookieSource::Firefox),
            media_args(&local, &CookieSource::Anonymous)
        );
    }

    #[test]
    fn vivaldi_is_scoped_to_youtube_and_reports_locked_browser() {
        let url = Url::parse("https://www.youtube.com/watch?v=Qx5vwgJ2-zI").unwrap();
        let args = media_args(&url, &CookieSource::Vivaldi);
        assert!(args.ends_with(&options(&["--cookies-from-browser", "vivaldi"])));
        assert!(RecentAnalysis::cookie_source(&args) == CookieSource::Vivaldi);
        assert!(
            MediaError::request("Could not copy Chrome cookie database".into(), "", &args)
                .message
                .contains("Close all Vivaldi")
        );
        let local = Url::parse("http://127.0.0.1/test").unwrap();
        assert_eq!(
            media_args(&local, &CookieSource::Vivaldi),
            media_args(&local, &CookieSource::Anonymous)
        );
    }

    #[test]
    fn cookies_require_explicit_local_file_and_youtube_https() {
        let url = Url::parse("https://www.youtube.com/watch?v=FOqxuzEr4R4").unwrap();
        let anonymous = media_args(&url, &CookieSource::Anonymous);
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
            assert_eq!(
                media_args(&url, &CookieSource::File(invalid.into())),
                anonymous
            );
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
        assert!(media_args(&url, &CookieSource::File(file.clone().into()))
            .ends_with(&["--cookies".into(), file.clone()]));
        let fixture = Url::parse("http://127.0.0.1/test").unwrap();
        assert_eq!(
            media_args(&fixture, &CookieSource::File(file.into())),
            media_args(&fixture, &CookieSource::Anonymous)
        );
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn analysis_reuse_requires_same_video_and_session_within_five_minutes() {
        let (url, _) = input_url("https://youtu.be/jP6DQjz2420?si=share").unwrap();
        let mut recent = RecentAnalysis {
            url: url.clone(),
            cookies: CookieSource::Anonymous,
            when: std::time::Instant::now(),
            json: String::new(),
        };
        assert!(recent.matches(&url, &CookieSource::Anonymous));
        assert!(!recent.matches(
            &input_url("https://youtu.be/abcdefghijk").unwrap().0,
            &CookieSource::Anonymous
        ));
        assert!(!recent.matches(
            &url,
            &RecentAnalysis::cookie_source(&options(&["--cookies", "example.txt"]))
        ));
        recent.when -= Duration::from_secs(301);
        assert!(!recent.matches(&url, &CookieSource::Anonymous));
    }

    #[test]
    fn distinguishes_youtube_verification_from_network_errors() {
        for apostrophe in ["'", "’"] {
            let detail =
                format!("ERROR: [youtube] Sign in to confirm you{apostrophe}re not a bot.");
            let error = MediaError::tool(detail.clone(), METADATA_ERROR);
            assert!(error.message.contains("sign-in verification"));
            assert!(error.message.contains("anonymous"));
            assert!(MediaError::request(
                detail.clone(),
                METADATA_ERROR,
                &options(&["--cookies", "private.txt"])
            )
            .message
            .contains("selected cookies file"));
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
    fn sizes_include_preferred_audio_and_do_not_double_count_muxed_tracks() {
        let result = parse_analysis(r#"{"duration":100,"formats":[
            {"format_id":"v","height":2160,"vcodec":"vp9","filesize":1000000000,"filesize_approx":5},
            {"format_id":"m","height":720,"vcodec":"avc1","acodec":"mp4a","filesize":100},
            {"format_id":"o","acodec":"opus","abr":160,"filesize_approx":2100000},
            {"format_id":"a","acodec":"mp4a.40.2","abr":128}
        ]}"#,String::new(),None).unwrap();
        assert_eq!(result.qualities[0].download_bytes, Some(1_001_600_000.0));
        assert!(result.qualities[0].estimated_size);
        assert_eq!(result.qualities[1].download_bytes, Some(100.0));
        assert!(!result.qualities[1].estimated_size);
        assert_eq!(result.audio_qualities[0].download_bytes, Some(2_100_000.0));
        assert!(result.audio_qualities[0].estimated_size);
        assert_eq!(stream_size(&Value::Null, None, true, false).0, None);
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
        assert_eq!(
            format_selector(&request),
            "137[acodec!=none]/bestaudio/best"
        );
        request.suggested_file_name = "../video.mp3".to_owned();
        assert!(suggested_file_name(&request).is_err());
    }
}
