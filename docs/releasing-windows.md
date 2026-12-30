# Windows releases

Maxframe ships two Windows x64 packages built with Rust and Tauri. The installer uses NSIS. The portable executable runs directly and creates a writable `MaxframeData` directory next to itself for settings, logs, and its extracted media tools.

| Build command                  | File in `dist/`                           |
| ------------------------------ | ----------------------------------------- |
| `npm run compile:win`          | `Maxframe-<version>-win-x64.exe`          |
| `npm run compile:win:portable` | `Maxframe-<version>-portable-win-x64.exe` |

On a Windows development machine, run `npm ci` and `npm run desktop:media -- --download` before building either package. Both contain yt-dlp and FFmpeg. Both use Microsoft Edge WebView2, and the installer can bootstrap the runtime when needed.

The Tauri packages are unsigned and updates are currently manual. Download a newer installer or portable executable from [GitHub Releases](https://github.com/joaobispo2077/maxframe/releases). For the portable build, keep the executable in the same folder to retain `MaxframeData`.

## Release validation

The release workflow determines the next semantic-release version before building either package. The Windows reusable workflow builds the two packages on separate runners, smoke-tests the exact artifacts, and runs the full desktop suite. The installer smoke uses a silent install on a fresh runner. The portable smoke verifies startup, bundled tools, media output, and persistence next to the executable.

Publication waits for the Windows release report and successful pull request CI readiness for the release revision. The workflow publishes the same package files that passed smoke tests. It uploads a 720p-or-smaller desktop recording with seven-day retention and retains the report separately.

Run [Windows package smoke](../.github/workflows/installer-smoke.yml) manually for the same build and verification workflow without publishing. See [Maxframe quality gates](maxframe-quality-gates.md) for the case and report policy.
