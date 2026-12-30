use super::*;
use crate::tools::Tool;

fn test_state(log_path: PathBuf) -> AppState {
    let missing = Tool {
        executable: PathBuf::new(),
        found: false,
    };
    AppState {
        cookies: Mutex::new(CookieSource::Anonymous),
        browser_setting: PathBuf::new(),
        tools: MediaTools {
            analysis: Default::default(),
            cookies: CookieSource::Anonymous,
            ytdlp: missing.clone(),
            ffmpeg: missing,
        },
        log_path,
        debug: AtomicBool::new(false),
        diagnostics: Default::default(),
        download: Default::default(),
    }
}

#[test]
fn diagnostic_path_caps_characters_without_splitting_unicode() {
    assert_eq!(diagnostic_path("short"), "short");
    assert_eq!(diagnostic_path(&"á".repeat(501)), "á".repeat(500));
}

#[test]
fn late_failures_and_cancellations_do_not_replace_current_diagnostics() {
    let state = test_state(PathBuf::new());
    let first = state.start_operation("first");
    state.report_error(first, "old".to_owned().into());
    let current = state.start_operation("current");
    state.report_error(first, "late".to_owned().into());
    state.report_error(current, CANCELED.to_owned().into());
    let snapshot = lock(&state.diagnostics);
    assert_eq!(snapshot.url.as_deref(), Some("current"));
    assert!(snapshot.error.is_none());
    assert!(snapshot.detail.is_none());
}

#[test]
fn only_debug_mode_writes_a_media_error_to_disk() {
    let dir = std::env::temp_dir().join(format!("maxframe-log-test-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let state = test_state(dir.join("debug.log"));
    let seq = state.start_operation("video");
    state.report_error(seq, "hidden".to_owned().into());
    assert!(!state.log_path.exists());
    state.debug.store(true, Ordering::Release);
    state.report_error(
        seq,
        MediaError {
            message: "failed".into(),
            detail: Some("detail".into()),
        },
    );
    let log = fs::read_to_string(&state.log_path).unwrap();
    fs::remove_file(&state.log_path).unwrap();
    fs::remove_dir(dir).unwrap();
    let entry: serde_json::Value = serde_json::from_str(&log).unwrap();
    assert_eq!(entry["submittedUrl"], "video");
    assert_eq!(entry["error"], "failed");
    assert_eq!(entry["errorDetail"], "detail");
}

#[test]
fn a_cancelled_download_holds_its_slot_until_it_exits() {
    let state = test_state(PathBuf::new());
    let first = state.reserve_download().unwrap();
    first.flag.store(true, Ordering::Release);
    assert!(state.reserve_download().is_err());
    drop(first);
    let next = state.reserve_download().unwrap();
    assert!(!next.flag.load(Ordering::Acquire));
}
