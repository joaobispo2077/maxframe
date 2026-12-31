use std::{
    ffi::{OsStr, OsString},
    io::{self, BufRead, BufReader, Read, Write},
    process::{Child, Command, ExitStatus, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, Instant},
};

const STDOUT_LIMIT: usize = 50 * 1024 * 1024;
const STDERR_LIMIT: usize = 8192;
const POLL_INTERVAL: Duration = Duration::from_millis(40);

pub(crate) const CANCELED: &str = "Download canceled.";

pub(crate) struct Captured {
    pub status: ExitStatus,
    pub stdout: String,
    pub stderr: String,
}

impl Captured {
    pub fn require_success(self) -> Result<Self, String> {
        if self.status.success() {
            return Ok(self);
        }
        let detail = self.stderr.trim();
        if detail.is_empty() {
            Err(format!("Media tool exited with {}.", self.status))
        } else {
            Err(detail.to_owned())
        }
    }
}

pub(crate) fn run(
    executable: &OsStr,
    args: &[OsString],
    timeout: Option<Duration>,
    canceled: Option<&AtomicBool>,
    input: Option<&str>,
    progress: impl Fn(&str) + Sync,
) -> Result<Captured, String> {
    if is_canceled(canceled) {
        return Err(CANCELED.to_owned());
    }

    let mut command = Command::new(executable);
    // yt-dlp starts its own Node runtime. App launchers and test runners
    // can inject loaders that interfere with that isolated process.
    command.env_remove("NODE_OPTIONS").env_remove("NODE_PATH");
    command
        .args(args)
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        use windows_sys::Win32::System::Threading::CREATE_NO_WINDOW;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = command
        .spawn()
        .map_err(|error| format!("Could not start {}: {error}", executable.to_string_lossy()))?;
    let tree = match ProcessTree::attach(&mut child) {
        Ok(tree) => tree,
        Err(error) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!("Could not supervise the media tool: {error}"));
        }
    };
    let stdout = child.stdout.take().expect("stdout was piped");
    let stderr = child.stderr.take().expect("stderr was piped");

    thread::scope(|scope| -> Result<_, String> {
        let writer = child
            .stdin
            .take()
            .zip(input)
            .map(|(mut pipe, text)| scope.spawn(move || pipe.write_all(text.as_bytes())));
        let stdout = scope.spawn(|| drain(stdout, STDOUT_LIMIT, false, &progress));
        let stderr = scope.spawn(|| drain(stderr, STDERR_LIMIT, true, &progress));
        let status = wait(&mut child, timeout, canceled);
        if status.is_err() {
            let _ = child.kill();
        }
        // Closing the Windows Job terminates any remaining workers (such as FFmpeg)
        // even when the main process exits before its children release the pipes.
        drop(tree);
        let _ = child.wait();
        if let Some(writer) = writer {
            let result = writer
                .join()
                .map_err(|_| "Metadata writer stopped.".to_string())?;
            if status.as_ref().is_ok_and(ExitStatus::success) {
                result.map_err(|error| error.to_string())?;
            }
        }
        let stdout = stdout
            .join()
            .map_err(|_| "The media tool output reader stopped.".to_owned())?
            .map_err(|error| error.to_string())?;
        let stderr = stderr
            .join()
            .map_err(|_| "The media tool error reader stopped.".to_owned())?
            .map_err(|error| error.to_string())?;
        Ok(Captured {
            status: status?,
            stdout,
            stderr,
        })
    })
}

fn is_canceled(canceled: Option<&AtomicBool>) -> bool {
    canceled.is_some_and(|flag| flag.load(Ordering::Acquire))
}

fn wait(
    child: &mut Child,
    timeout: Option<Duration>,
    canceled: Option<&AtomicBool>,
) -> Result<ExitStatus, String> {
    let start = Instant::now();
    loop {
        if is_canceled(canceled) {
            return Err(CANCELED.to_owned());
        }
        if let Some(status) = child.try_wait().map_err(|error| error.to_string())? {
            return Ok(status);
        }
        if timeout.is_some_and(|timeout| start.elapsed() >= timeout) {
            return Err("The media tool timed out.".to_owned());
        }
        thread::sleep(POLL_INTERVAL);
    }
}

fn drain(
    input: impl Read,
    limit: usize,
    keep_tail: bool,
    progress: &impl Fn(&str),
) -> io::Result<String> {
    let mut input = BufReader::new(input);
    let mut captured = Vec::new();
    let mut line = Vec::new();
    while input.read_until(b'\n', &mut line)? != 0 {
        let text = String::from_utf8_lossy(&line);
        let text = text.trim_end_matches(['\r', '\n']);
        if !text.is_empty() {
            progress(text);
        }
        if keep_tail {
            let tail = &line[line.len().saturating_sub(limit)..];
            let overflow = (captured.len() + tail.len()).saturating_sub(limit);
            captured.drain(..overflow);
            captured.extend_from_slice(tail);
        } else if captured.len() < limit {
            let available = (limit - captured.len()).min(line.len());
            captured.extend_from_slice(&line[..available]);
        }
        line.clear();
    }
    Ok(String::from_utf8_lossy(&captured).into_owned())
}

#[cfg(windows)]
struct ProcessTree {
    _handle: Option<std::os::windows::io::OwnedHandle>,
}

#[cfg(windows)]
impl ProcessTree {
    fn attach(child: &mut Child) -> io::Result<Self> {
        use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
        use windows_sys::Win32::System::JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
            SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        };

        // These Win32 calls only use owned process/job handles and a stack-bound buffer
        // whose lifetime covers SetInformationJobObject.
        let job = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if job.is_null() {
            return Err(io::Error::last_os_error());
        }
        let handle = unsafe { OwnedHandle::from_raw_handle(job) };
        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let set = unsafe {
            SetInformationJobObject(
                handle.as_raw_handle(),
                JobObjectExtendedLimitInformation,
                (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                std::mem::size_of_val(&limits) as u32,
            )
        };
        if set == 0 {
            return Err(io::Error::last_os_error());
        }
        let assigned =
            unsafe { AssignProcessToJobObject(handle.as_raw_handle(), child.as_raw_handle()) };
        if assigned == 0 {
            let error = io::Error::last_os_error();
            return if child.try_wait()?.is_some() {
                Ok(Self { _handle: None })
            } else {
                Err(error)
            };
        }
        Ok(Self {
            _handle: Some(handle),
        })
    }
}

#[cfg(not(windows))]
struct ProcessTree;

#[cfg(not(windows))]
impl ProcessTree {
    fn attach(_child: &mut Child) -> io::Result<Self> {
        Ok(Self)
    }
}
