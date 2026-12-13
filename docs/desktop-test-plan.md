# Windows desktop UI test plan

WebdriverIO drives the actual Maxframe Tauri window by attaching Microsoft Edge WebDriver to its WebView2 instance. Cypress exercises React components and runs axe against the built renderer. The Windows suite launches yt-dlp and FFmpeg through Rust against a local media server. The installer and portable checks use the release executables in separate Windows jobs.

| ID     | Required outcome                                                                                                                                            | Stage           |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| UI-01  | Launch Maxframe and navigate Analyze, Queue, and Settings.                                                                                                  | PR and release  |
| UI-02  | Analyze a controlled video and display usable format metadata.                                                                                              | PR and release  |
| UI-03  | Display an invalid-input error and recover with a valid source.                                                                                             | Release         |
| UI-04  | Switch between MP4 and MP3 and expose the corresponding download choice.                                                                                    | Release         |
| UI-05  | Observe real progress and verify the saved media decodes. Exercise the native Save dialog in the full suite.                                                | PR and release  |
| UI-06  | Cancel an active transfer and successfully finish a subsequent transfer.                                                                                    | PR and release  |
| UI-07  | Add multiple URLs, reorder jobs, and remove them.                                                                                                           | Release         |
| UI-08  | Show failed, completed, and cancelled jobs in queue history.                                                                                                | Release         |
| UI-09  | Restart after changing preferences and transfer with the saved format and output folder.                                                                    | Release         |
| UI-10  | Show diagnostics after a controlled failure and return to the standard error view with diagnostics disabled.                                                | Release         |
| UI-11  | Navigate the Analyze controls by keyboard and submit using Enter. Cypress also scans the built renderer with axe.                                           | Release         |
| WIN-01 | Silently install the release installer on a clean runner, check bundled media tools, launch the installed app, and use its window controls.                 | Installer smoke |
| WIN-02 | Cancel and accept the real Windows folder chooser. Use and remember the selected directory.                                                                 | Release         |
| WIN-03 | Exercise the Rust media commands and verify output, cancellation, and recovery.                                                                             | Release         |
| WIN-04 | Surface a real yt-dlp failure and keep the app usable for later analysis.                                                                                   | Release         |
| WIN-05 | Start the portable executable from a writable folder, verify bundled media and decoded output, and retain settings next to the executable across a restart. | Portable smoke  |

The four PR cases run when desktop code or its test and build inputs change. Release requires all listed desktop cases and both exact-package checks. The [quality report](maxframe-quality-gates.md) records required case IDs, measured outcomes, and evidence from the current run. GitHub retains a desktop video up to 720p for seven days when recording succeeds.
