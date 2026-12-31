<img src=".github/assets/maxframe-logo-icon.png" width="72" alt="" />

# Maxframe

Download YouTube videos as **MP4 video** or **MP3 audio** on Windows. Compare resolution, frame rate, and download size before saving a file, or queue multiple links and let Maxframe work through them.

[**Download for Windows x64**](https://github.com/joaobispo2077/maxframe/releases/latest) · [Release history](CHANGELOG.md) · [Report a problem](https://github.com/joaobispo2077/maxframe/issues)

[![CI](https://github.com/joaobispo2077/maxframe/actions/workflows/ci.yml/badge.svg)](https://github.com/joaobispo2077/maxframe/actions/workflows/ci.yml)
[![Release](https://github.com/joaobispo2077/maxframe/actions/workflows/release.yml/badge.svg)](https://github.com/joaobispo2077/maxframe/actions/workflows/release.yml)

## Choose a Windows build

Open the [latest release](https://github.com/joaobispo2077/maxframe/releases/latest) and expand **Assets**. Both builds include yt-dlp and FFmpeg and use Microsoft Edge WebView2.

| Build     | File                                      | How to use it                                                                                                         |
| --------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Installer | `Maxframe-<version>-win-x64.exe`          | Run the installer. It can install WebView2 if needed.                                                                 |
| Portable  | `Maxframe-<version>-portable-win-x64.exe` | Save the executable in a writable folder and run it directly. Keep the adjacent `MaxframeData` folder when upgrading. |

The Windows builds are unsigned. To update Maxframe, download a new build from GitHub Releases.

## Save a video or audio file

1. In **Analyze**, paste a YouTube video link and select **MP4 video** or **MP3 audio only**.
2. Select **Check quality** to see the available formats and sizes.
3. Choose the best available option or select **Download** beside a specific format. Pick where to save the file.

An **≈** beside a size marks an estimate. If yt-dlp cannot report or estimate a size, Maxframe shows **Size unavailable**. For MP3, Maxframe shows the size of the source download. The converted audio file can be a different size.

## Download a batch

Paste one link per line in **Analyze**. **Check first link** previews the first video. To process every link, select the button that shows the count, such as **Add 3 to queue**.

Reorder or remove items, then select **Start queue**. Maxframe uses the last save folder or asks you to choose one. If some downloads fail, use **Add failed links back to queue** to retry them without repeating completed downloads.

A video link that includes a playlist downloads only that video. Paste individual links for the other videos you want.

## If YouTube asks for verification

Maxframe starts with anonymous access. To use a YouTube session, open **Settings → YouTube sign-in**.

- **Use Firefox** lets yt-dlp read your Firefox session locally without a cookie export.
- **Use Vivaldi** requires you to close Vivaldi, including background processes, before downloading. If the queue pauses, close Vivaldi and select **Start queue** again.
- **Choose cookies file** accepts a private, writable Netscape-format file for the current session. Keep it outside the repository and never attach it to an issue or report.

Maxframe remembers your browser choice. Select **Use anonymous access** to turn it off. You can also set `MAXFRAME_YOUTUBE_COOKIES` to an absolute file path before launch if no browser or anonymous preference is saved.

## Troubleshooting

- **A download stopped.** Select **Try again** to retry the same format. Maxframe checks GitHub for updates to the bundled yt-dlp on startup. Choose **Update yt-dlp** to download the official release. Maxframe verifies its SHA-256 checksum before using it. An explicit `YT_DLP_PATH` overrides managed updates.
- **You need more detail.** Enable **Debug mode** in **Settings**, reproduce the problem, and select **Copy report**. Review URLs, paths, and error details before sharing the report. Turn debug mode off when finished.

## Run from source

Maxframe uses Rust and Tauri for native operations and React with TypeScript for the interface. On Windows x64, install Node.js 24.10 or newer, the Rust MSVC toolchain, Visual Studio C++ Build Tools, and Microsoft Edge WebView2.

From the repository root, run the following in PowerShell.

```powershell
npm ci
npm start
```

`npm run dev` starts the same desktop app. Both commands stage yt-dlp and FFmpeg automatically. If Rust defaults to GNU, install the MSVC toolchain with `rustup toolchain install stable-x86_64-pc-windows-msvc`. The launcher selects it for Maxframe only.

| Task                                  | Command                                |
| ------------------------------------- | -------------------------------------- |
| Check types and lint                  | `npm run typecheck` and `npm run lint` |
| Run unit tests                        | `npm run test:unit`                    |
| Test renderer components with Cypress | `npm run test:e2e`                     |
| Build the installer                   | `npm run compile:win`                  |
| Build the portable executable         | `npm run compile:win:portable`         |

### Windows desktop tests

Run these commands in an interactive Windows session. The core suite drives the Tauri window through WebdriverIO and uses local media fixtures.

```powershell
npm --prefix tests/desktop ci
npm run desktop:build:test
npm run test:desktop
```

For the full suite, set `$env:MAXFRAME_DESKTOP_SUITE = 'full'` before the final command. See the [desktop test plan](docs/desktop-test-plan.md) for the cases and expected results.

## Releases and quality checks

Changes move from feature branches through `develop`, `release`, and `main`. Desktop pull requests require the core Windows suite and Rust checks. Cypress covers the renderer and accessibility. The mutation threshold is 68% for applicable JavaScript and TypeScript changes.

The release workflow runs the full Windows suite and tests the exact installer and portable executable before publication. GitHub Actions retains desktop recordings for seven days. See the [quality gates](docs/maxframe-quality-gates.md) and [Windows release guide](docs/releasing-windows.md) for reports and packaging details.

### Maintainer checks

- Run `npm run test:mutation:pr` for the pull request profile or `npm run test:mutation` for the full suite. The [scheduled mutation workflow](.github/workflows/stryker-full.yml) runs the full suite without an incremental cache.
- Use the [Windows smoke workflow](.github/workflows/installer-smoke.yml) to verify both packages without publishing. The separate [yt-dlp smoke workflow](.github/workflows/yt-dlp-smoke.yml) tests against YouTube and needs network access.
- [Release automation](.github/workflows/release.yml) uses semantic-release and the repository secret `GH_TOKEN` to publish GitHub assets and commit the version and changelog to `release`. It does not publish an npm package.
