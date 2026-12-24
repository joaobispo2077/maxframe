# Maxframe

![CI](https://github.com/joaobispo2077/maxframe/actions/workflows/ci.yml/badge.svg)
![Release](https://github.com/joaobispo2077/maxframe/actions/workflows/release.yml/badge.svg)
![Maxframe Logo](.github/assets/maxframe-logo.png)

Windows desktop app for transparent, high-quality video downloads. Tauri and Rust manage native operations, with a React and TypeScript UI.

## YouTube verification

For Firefox, open Settings → YouTube sign-in → Use Firefox. Maxframe saves the browser choice and uses yt-dlp’s Firefox integration during YouTube analysis and downloads. No cookie export is required.

For Vivaldi, select Settings → YouTube sign-in → Use Vivaldi. Close Vivaldi completely before analyzing or downloading and keep it closed for the whole queue. Maxframe saves the browser preference and asks yt-dlp to read the local session directly for YouTube. No manual export is needed. Select Use anonymous access to turn this off.

In the Tauri app, open Settings → YouTube sign-in → Choose cookies file. Select a private, writable copy of a Netscape-format YouTube cookies.txt file and retry your link. Maxframe remembers the selection until exit. Use anonymous access clears it for the session. Neither option deletes the file.

Maxframe tries anonymous access when the optional cookie path is empty, relative, missing, or points to a directory. Public videos can work without any configuration. YouTube may still require sign-in.

If YouTube requires sign-in, you can opt in to using your own dedicated YouTube cookies file in Netscape format. Set `$env:MAXFRAME_YOUTUBE_COOKIES = 'C:\private\youtube.txt'` in PowerShell before starting Maxframe. Use an absolute path to a private, writable copy outside this repository. yt-dlp can update the file. Keep it private like a password and never attach it to a report. Maxframe does not import browser cookies automatically. To disable this option, run `Remove-Item Env:MAXFRAME_YOUTUBE_COOKIES` and restart Maxframe.

## Windows development

Use Node.js 24.10 or newer, the Windows Rust MSVC toolchain, Visual Studio C++ Build Tools, and Microsoft Edge WebView2.

```powershell
npm ci
npm start
```

Both `npm start` and `npm run dev` launch the Tauri window and stage yt-dlp and FFmpeg automatically. If Windows defaults to GNU Rust, install the MSVC toolchain with `rustup toolchain install stable-x86_64-pc-windows-msvc`. The launcher selects it for Maxframe only.

`npm run compile:win` creates the Windows installer in `dist/`. `npm run compile:win:portable` creates the portable executable, which runs directly and keeps its settings in `MaxframeData` beside the executable.

Install the desktop harness with `npm --prefix tests/desktop ci`. Run `npm run desktop:build:test` followed by `npm run test:desktop` to drive the Tauri window through the core desktop cases. Set `MAXFRAME_DESKTOP_SUITE=full` to include the additional Windows release cases. The native folder picker check needs an interactive Windows session.

`npm run start:electron` remains available for comparison during migration. The Electron dev app resolves yt-dlp and FFmpeg on `PATH` or through `YT_DLP_PATH` and `FFMPEG_PATH`.

- **Tests / CI without yt-dlp** — Set **`MAXFRAME_FAKE_VIDEO_METADATA=1`** so analyze uses deterministic in-memory metadata (default for the `unit-tests` job in `.github/workflows/ci.yml`).
- **Optional real-tool smoke** — Use the manual/weekly workflow [yt-dlp smoke](.github/workflows/yt-dlp-smoke.yml) (`workflow_dispatch`, Mondays 07:00 UTC) when you want a maintainer-only check with network and upstream binaries (not part of default PR CI). It prints current ffmpeg/yt-dlp versions **and** downloads pinned yt-dlp `2025.08.11` to assert the analyze upgrade prompt.

## CI Workflows

GitHub Actions workflows include:

- `CI` (`.github/workflows/ci.yml`)
  - Validates PRs targeting `develop`, `release` and `main`. Desktop changes require the core Windows UI cases and Rust checks. Cypress covers the renderer and accessibility.
  - Stryker remains required at 68 for applicable JavaScript and TypeScript changes. `CI readiness` checks the required results and their evidence. Download the desktop quality report from the run artifacts.
- `Stryker full` (`.github/workflows/stryker-full.yml`) — weekly and manual **non-incremental** mutation run on `ubuntu-latest` (mitigates incremental drift after dependency-only changes).
- `yt-dlp smoke (optional)` (`.github/workflows/yt-dlp-smoke.yml`) — weekly and manual; **not** on PRs. Current-tool version dump plus an integration smoke that pins yt-dlp `2025.08.11` and checks the outdated-extractor upgrade prompt against YouTube.
- `Release` (`.github/workflows/release.yml`)
  - Publishing requires CI readiness, the full Windows desktop suite, and smoke tests of the exact installer and portable artifacts that will ship.
  - The release attaches the Windows installer and portable executable. One low-resolution video from the desktop run is retained as a GitHub Actions artifact for seven days.
  - Uses [semantic-release](https://github.com/semantic-release/semantic-release) on the **`release`** branch with `release.config.mjs` (changelog, GitHub release, no npm publish, git-committed version bump).
  - Requires a repository secret **`GH_TOKEN`**: a fine-grained or classic PAT with permission to push to `release`, create releases, and bypass branch protection if your rules block bot pushes (semantic-release commits `CHANGELOG.md`, `package.json`, and `package-lock.json`). The `release` job sets both `GH_TOKEN` and `GITHUB_TOKEN` to this value for GitHub API access.

## GitFlow Branch Model

Promotion flow:

`feature/* -> dev -> release -> main`

- `main`: production branch
- `release`: UAT branch and release tag source
- `dev`: stable integration branch
- `feature/*`: feature development branches

### Required checks (recommended branch protection)

Recommended required checks:

- `Typecheck`
- `Unit Tests`
- `E2E Tests (Cypress Component)` for:
  - `dev -> release`
  - `release -> main`

## Local Commands (same as CI)

Use **Node.js 24.10+** locally (required by **semantic-release v25** and matched in GitHub Actions).

- `npm run typecheck`
- `npm run test:unit`
- `npm run test:e2e`
- `npm run test:mutation` (strict full baseline — all `src/**`, static mutants run)
- `npm run test:mutation:incremental` (strict incremental; cache: `reports/stryker-incremental.json`)
- `npm run test:mutation:pr` (PR fast profile — mirrors promotion PR CI)
- `npm run test:mutation:pr:incremental` (PR fast incremental; cache: `reports/stryker-incremental.pr.json`)
- `npm run lint`
- `npm run release:local` (local semantic-release with `--no-ci`; CI uses `npm run release`)

## Troubleshooting CI

- If Cypress fails due to environment dependencies, confirm Linux packages in `ci.yml` match your Cypress/Electron version.
- If the release workflow fails, confirm `GH_TOKEN` is set and has sufficient scope, and that commits on `release` follow [Conventional Commits](https://www.conventionalcommits.org/) so semantic-release can infer the next version.
- If peer dependency conflicts appear in CI install, check lockfile consistency before merges.
