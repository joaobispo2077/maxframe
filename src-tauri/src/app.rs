use serde::Serialize;
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, MutexGuard, PoisonError,
    },
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::{
    media::{self, Analysis, DownloadRequest, DownloadResult, MediaError},
    process::CANCELED,
    tools::{CookieSource, MediaTools},
};

type DownloadGate = Arc<Mutex<Option<Arc<AtomicBool>>>>;

#[cfg(test)]
mod tests;

struct AppState {
    updater: Arc<crate::updater::Updater>,
    cookies: Mutex<CookieSource>,
    browser_setting: PathBuf,
    tools: MediaTools,
    log_path: PathBuf,
    debug: AtomicBool,
    diagnostics: Mutex<DiagnosticState>,
    download: DownloadGate,
}

#[derive(Clone, Default)]
struct DiagnosticState {
    sequence: u64,
    url: Option<String>,
    error: Option<String>,
    detail: Option<String>,
}

impl AppState {
    fn media_tools(&self) -> MediaTools {
        let mut tools = self.tools.clone();
        tools.ytdlp = self.updater.active();
        tools.cookies = lock(&self.cookies).clone();
        tools
    }

    fn start_operation(&self, url: &str) -> u64 {
        let mut current = lock(&self.diagnostics);
        current.sequence += 1;
        current.url = Some(url.to_owned());
        current.error = None;
        current.detail = None;
        current.sequence
    }

    fn report_error(&self, sequence: u64, error: MediaError) -> String {
        if error.message == CANCELED {
            return error.message;
        }
        let mut current = lock(&self.diagnostics);
        if current.sequence == sequence {
            current.error = Some(error.message.clone());
            current.detail = error.detail.clone();
            if self.debug.load(Ordering::Acquire) {
                self.append_log(&current);
            }
        }
        error.message
    }

    fn append_log(&self, current: &DiagnosticState) {
        let Ok(mut log) = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.log_path)
        else {
            return;
        };
        let entry = serde_json::json!({
            "event": "media-error",
            "submittedUrl": current.url,
            "error": current.error,
            "errorDetail": current.detail,
        });
        let _ = writeln!(log, "{entry}");
    }

    fn reserve_download(&self) -> Result<DownloadReservation, String> {
        let mut active = lock(&self.download);
        if active.is_some() {
            return Err("A download is already in progress.".to_owned());
        }
        let flag = Arc::new(AtomicBool::new(false));
        *active = Some(Arc::clone(&flag));
        Ok(DownloadReservation {
            flag,
            gate: Arc::clone(&self.download),
        })
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

struct DownloadReservation {
    flag: Arc<AtomicBool>,
    gate: DownloadGate,
}

impl Drop for DownloadReservation {
    fn drop(&mut self) {
        *lock(&self.gate) = None;
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InitialState {
    app_name: &'static str,
    status: &'static str,
    is_portable: bool,
    title_bar_inset: TitleBarInset,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TitleBarInset {
    height: u32,
    pad_left: u32,
    pad_right: u32,
}

#[derive(Clone, Serialize)]
struct Progress<'a> {
    line: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FolderResult {
    canceled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    folder_path: Option<PathBuf>,
}

#[derive(Serialize)]
struct CancelResult {
    canceled: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Diagnostics {
    ytdlp_path: PathBuf,
    ytdlp_found: bool,
    ffmpeg_path: PathBuf,
    ffmpeg_found: bool,
    platform: &'static str,
    arch: &'static str,
    app_version: String,
    path_env: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    last_error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    last_error_detail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    last_submitted_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ytdlp_version: Option<String>,
}

#[tauri::command]
fn get_initial_state() -> InitialState {
    InitialState {
        app_name: "Maxframe",
        status: "ready",
        is_portable: cfg!(feature = "portable"),
        title_bar_inset: TitleBarInset {
            height: 40,
            pad_left: 0,
            pad_right: 0,
        },
    }
}

#[tauri::command]
fn ping(payload: String) -> String {
    payload
}

fn choose_cookies(window: &WebviewWindow) -> Result<Option<PathBuf>, String> {
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(window)
        .set_title("Choose a private YouTube cookies file")
        .add_filter("Netscape cookies", &["txt"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|_| "Invalid file")?;
    if !media::valid_cookies(&path) {
        return Err("Choose a writable Netscape cookies.txt file in Settings.".into());
    }
    Ok(Some(path))
}

#[tauri::command]
async fn analyze_video_url(url: String, state: State<'_, AppState>) -> Result<Analysis, String> {
    let sequence = state.start_operation(&url);
    let (input, video_id) =
        media::input_url(&url).map_err(|error| state.report_error(sequence, error.into()))?;
    let tools = state.media_tools();
    run_blocking(move || media::analyze(&tools, url, &input, video_id))
        .await?
        .map_err(|error| state.report_error(sequence, error))
}

#[tauri::command]
async fn download_video(
    request: DownloadRequest,
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<DownloadResult, String> {
    let reservation = state.reserve_download()?;
    let sequence = state.start_operation(&request.url);
    let (input, _) = media::input_url(&request.url)
        .map_err(|error| state.report_error(sequence, error.into()))?;
    let tools = state.media_tools();
    run_blocking(move || -> Result<_, MediaError> {
        let file_path = output_path(&request, &window)?;
        media::download(
            &tools,
            &request,
            &input,
            &file_path,
            &reservation.flag,
            |line| {
                let _ = window.emit("download-progress", Progress { line });
            },
        )
    })
    .await?
    .map_err(|error| state.report_error(sequence, error))
}

fn output_path(request: &DownloadRequest, window: &WebviewWindow) -> Result<PathBuf, String> {
    let filename = media::suggested_file_name(request)?;
    if let Some(folder) = &request.output_dir {
        return Ok(folder.join(filename));
    }
    let dialog = window
        .dialog()
        .file()
        .set_parent(window)
        .set_title("Save download")
        .set_file_name(filename)
        .add_filter("Media", &[request.output_mode.extension()]);
    #[cfg(all(feature = "desktop-test-fixtures", debug_assertions))]
    let dialog = match fixture_dialog_directory("MAXFRAME_TEST_OUTPUT")? {
        Some(directory) => dialog.set_directory(directory),
        None => dialog,
    };
    dialog
        .blocking_save_file()
        .ok_or_else(|| CANCELED.to_owned())?
        .into_path()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn cancel_download(state: State<'_, AppState>) -> CancelResult {
    let active = lock(&state.download);
    if let Some(flag) = active.as_ref() {
        flag.store(true, Ordering::Release);
    }
    CancelResult {
        canceled: active.is_some(),
    }
}

#[tauri::command]
async fn youtube_cookies(
    action: String,
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<&'static str, String> {
    match action.as_str() {
        "choose" => {
            let selected = run_blocking(move || choose_cookies(&window)).await??;
            if let Some(path) = selected {
                fs::write(&state.browser_setting, "file").map_err(|e| e.to_string())?;
                *lock(&state.cookies) = CookieSource::File(path);
            }
        }
        "firefox" | "vivaldi" | "clear" => {
            let (name, source) = match action.as_str() {
                "firefox" => ("firefox", CookieSource::Firefox),
                "vivaldi" => ("vivaldi", CookieSource::Vivaldi),
                _ => ("anonymous", CookieSource::Anonymous),
            };
            fs::write(&state.browser_setting, name).map_err(|e| e.to_string())?;
            *lock(&state.cookies) = source;
        }
        "status" => (),
        _ => return Err("Invalid action".into()),
    }
    if action != "status" {
        *lock(&state.tools.analysis) = None;
    }
    Ok(match &*lock(&state.cookies) {
        CookieSource::Vivaldi => "vivaldi",
        CookieSource::Firefox => "firefox",
        CookieSource::File(path) if media::valid_cookies(path) => "file",
        _ => "anonymous",
    })
}

#[tauri::command]
async fn pick_output_folder(window: WebviewWindow) -> Result<FolderResult, String> {
    run_blocking(move || {
        let dialog = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("Select output folder");
        #[cfg(all(feature = "desktop-test-fixtures", debug_assertions))]
        let dialog = match fixture_dialog_directory("MAXFRAME_TEST_DIALOG_FOLDER")? {
            Some(directory) => dialog.set_directory(directory),
            None => dialog,
        };
        let folder_path = dialog
            .blocking_pick_folder()
            .map(|path| path.into_path().map_err(|error| error.to_string()))
            .transpose()?;
        Ok(FolderResult {
            canceled: folder_path.is_none(),
            folder_path,
        })
    })
    .await?
}

#[cfg(all(feature = "desktop-test-fixtures", debug_assertions))]
fn fixture_dialog_directory(variable: &str) -> Result<Option<PathBuf>, String> {
    let Some(path) = std::env::var_os(variable).map(PathBuf::from) else {
        return Ok(None);
    };
    if !path.is_absolute() || !path.is_dir() {
        return Err(format!(
            "{variable} must be an absolute, existing directory."
        ));
    }
    Ok(Some(path))
}

#[tauri::command]
fn show_item_in_folder(app: AppHandle, file_path: PathBuf) -> Result<(), String> {
    if !file_path.is_absolute() || !file_path.is_file() {
        return Err("The downloaded file could not be found.".to_owned());
    }
    app.opener()
        .reveal_item_in_dir(file_path)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn set_debug_mode(enabled: bool, state: State<'_, AppState>) {
    state.debug.store(enabled, Ordering::Release);
}

#[tauri::command]
fn get_log_path(state: State<'_, AppState>) -> PathBuf {
    state.log_path.clone()
}

#[tauri::command]
async fn get_diagnostics(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Diagnostics, String> {
    let snapshot = lock(&state.diagnostics).clone();
    let tools = state.media_tools();
    let app_version = app.package_info().version.to_string();
    run_blocking(move || {
        let version = tools.ytdlp.version("--version").ok();
        Diagnostics {
            ytdlp_path: tools.ytdlp.executable,
            ytdlp_found: version.is_some(),
            ffmpeg_found: tools.ffmpeg.version("-version").is_ok(),
            ffmpeg_path: tools.ffmpeg.executable,
            platform: if cfg!(windows) {
                "win32"
            } else {
                std::env::consts::OS
            },
            arch: if cfg!(target_arch = "x86_64") {
                "x64"
            } else {
                std::env::consts::ARCH
            },
            app_version,
            path_env: "(omitted)".into(),
            last_error: snapshot.error,
            last_error_detail: snapshot.detail,
            last_submitted_url: snapshot.url,
            ytdlp_version: version,
        }
    })
    .await
}

#[tauri::command]
fn minimize_window(window: WebviewWindow) -> Result<(), String> {
    window.minimize().map_err(|error| error.to_string())
}

#[tauri::command]
fn maximize_window(window: WebviewWindow) -> Result<(), String> {
    window
        .is_maximized()
        .and_then(|maximized| {
            if maximized {
                window.unmaximize()
            } else {
                window.maximize()
            }
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn close_window(window: WebviewWindow) -> Result<(), String> {
    window.close().map_err(|error| error.to_string())
}

#[tauri::command]
fn start_dragging(window: WebviewWindow) -> Result<(), String> {
    window.start_dragging().map_err(|error| error.to_string())
}

#[tauri::command]
async fn ytdlp_update(
    action: crate::updater::Action,
    state: State<'_, AppState>,
) -> Result<crate::updater::View, String> {
    let updater = Arc::clone(&state.updater);
    let analysis = Arc::clone(&state.tools.analysis);
    let reservation = if matches!(action, crate::updater::Action::Install) {
        Some(state.reserve_download()?)
    } else {
        None
    };
    run_blocking(move || {
        let view = updater.run(action);
        if reservation.is_some() {
            *lock(&analysis) = None;
        }
        view
    })
    .await
}

async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> T + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| format!("The desktop operation stopped: {error}"))
}

fn profile_root(app: &AppHandle) -> Result<PathBuf, Box<dyn std::error::Error>> {
    #[cfg(all(feature = "desktop-test-fixtures", debug_assertions))]
    if let Some(profile) = std::env::var_os("MAXFRAME_TEST_PROFILE") {
        let profile = PathBuf::from(profile);
        if !profile.is_absolute() {
            return Err(io::Error::other("The desktop fixture profile must be absolute.").into());
        }
        return Ok(profile);
    }
    #[cfg(feature = "portable")]
    {
        let _ = app;
        Ok(crate::tools::portable_data_dir().map_err(io::Error::other)?)
    }
    #[cfg(not(feature = "portable"))]
    Ok(app.path().app_local_data_dir()?)
}

fn configure(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let handle = app.handle();
    let profile = profile_root(handle)?;
    let webview_profile = profile.join("webview");
    fs::create_dir_all(&webview_profile)?;
    #[cfg(all(feature = "desktop-test-fixtures", debug_assertions))]
    if std::env::var_os("MAXFRAME_TEST_PROFILE").is_some() {
        fs::write(profile.join("app.pid"), std::process::id().to_string())?;
    }
    let tools = MediaTools::resolve(&handle.path().resource_dir()?).map_err(io::Error::other)?;
    let browser_setting = profile.join("youtube-browser.txt");
    let source = match fs::read_to_string(&browser_setting).as_deref() {
        Ok("vivaldi") => CookieSource::Vivaldi,
        Ok("firefox") => CookieSource::Firefox,
        Ok("anonymous") => CookieSource::Anonymous,
        _ => std::env::var_os("MAXFRAME_YOUTUBE_COOKIES")
            .map(PathBuf::from)
            .map(CookieSource::File)
            .unwrap_or(CookieSource::Anonymous),
    };
    app.manage(AppState {
        updater: Arc::new(crate::updater::Updater::new(&profile, tools.ytdlp.clone())),
        browser_setting,
        cookies: Mutex::new(source),
        tools,
        log_path: profile.join("maxframe-debug.log"),
        debug: AtomicBool::new(false),
        diagnostics: Mutex::new(DiagnosticState::default()),
        download: Arc::new(Mutex::new(None)),
    });
    let main = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .ok_or_else(|| io::Error::other("Maxframe window configuration is missing."))?;
    let window = WebviewWindowBuilder::from_config(app, main)?
        .data_directory(webview_profile)
        .enable_clipboard_access()
        .on_navigation(|url| {
            matches!(url.host_str(), Some("localhost")) && url.scheme() == "tauri"
                || matches!(url.host_str(), Some("tauri.localhost"))
                    && matches!(url.scheme(), "http" | "https")
                || cfg!(debug_assertions)
                    && url.scheme() == "http"
                    && url.host_str() == Some("127.0.0.1")
                    && url.port() == Some(1420)
        });
    if cfg!(feature = "portable") {
        window.title("Maxframe (Portable)").build()?;
    } else {
        window.build()?;
    }
    Ok(())
}

pub(crate) fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(configure)
        .invoke_handler(tauri::generate_handler![
            get_initial_state,
            ytdlp_update,
            ping,
            analyze_video_url,
            download_video,
            cancel_download,
            pick_output_folder,
            youtube_cookies,
            show_item_in_folder,
            set_debug_mode,
            get_log_path,
            get_diagnostics,
            minimize_window,
            maximize_window,
            close_window,
            start_dragging
        ])
        .run(tauri::generate_context!())
        .expect("Maxframe could not start");
}
