# [1.12.0](https://github.com/joaobispo2077/maxframe/compare/v1.11.0...v1.12.0) (2026-12-31)


### Bug Fixes

* **ci:** attach EdgeDriver directly to the running Maxframe WebView2 window ([3f1d311](https://github.com/joaobispo2077/maxframe/commit/3f1d31183a66847a9efa3606b6504770fc00d5e0))
* **tauri:** cap diagnostic PATH and test native error and download state ([73fb345](https://github.com/joaobispo2077/maxframe/commit/73fb3458a698f5f9f91728cc61f1393adb94ac5a))
* **ci:** isolate WebView2 automation on Windows Server 2022 ([877bac4](https://github.com/joaobispo2077/maxframe/commit/877bac4bfc1b385f5c7436f165733c77fdaa6775))
* **queue:** preserve drive roots, pause on browser locks and requeue failed links ([d921294](https://github.com/joaobispo2077/maxframe/commit/d9212945bdeef8073289af83618bd5c78cad64c4))
* **desktop:** resolve Tauri CLI, validate media streams and correct Windows quality checks ([cfca453](https://github.com/joaobispo2077/maxframe/commit/cfca453d1ee4db5f6e3ee33fe26825eb279b7826))
* **test:** resolve Windows short paths before opening the folder picker ([2018fa4](https://github.com/joaobispo2077/maxframe/commit/2018fa46cca0623e9505294b2a30e8056f282900))
* **desktop:** select the running Tauri target with classic Edge WebDriver ([dac98d7](https://github.com/joaobispo2077/maxframe/commit/dac98d7305fd70d877b681e4952992e3e9f75541))
* **desktop:** update yt-dlp and support optional YouTube cookies in Settings ([ddea567](https://github.com/joaobispo2077/maxframe/commit/ddea5673fd5779c784c909f62d6c3d13e1664e0b))
* **deps:** use the patched workspace Vite version for main and preload ([11da89c](https://github.com/joaobispo2077/maxframe/commit/11da89c9f79d362d38216930ab5e28b84b5c823b))


### Features

* **desktop:** launch Maxframe with Tauri and manage MP4 and MP3 downloads in Rust ([09219e6](https://github.com/joaobispo2077/maxframe/commit/09219e6cbfe0d506eacbc78ccbf403dc9c6b9bef))
* **renderer:** show download sizes for the best format and each quality option ([40841d8](https://github.com/joaobispo2077/maxframe/commit/40841d84c3ec8f3f132693ce59f9d0df22230b3c))
* **tauri:** support Firefox and Vivaldi sessions, retry downloads and reuse media analysis ([87286a0](https://github.com/joaobispo2077/maxframe/commit/87286a0c49ae8a707bc6723e77e1ea34f0ead55e))

# [1.11.0](https://github.com/joaobispo2077/maxframe/compare/v1.10.0...v1.11.0) (2026-10-28)


### Bug Fixes

* ignore a missing yt-dlp update bridge on startup ([a578668](https://github.com/joaobispo2077/maxframe/commit/a578668e6cabf3dfefc119d75f90c5ad2ec7ee9a))


### Features

* compare yt-dlp versions and centralize update policy ([9865d35](https://github.com/joaobispo2077/maxframe/commit/9865d35aad381dc39a63bc6399f504e89aea5cb0))
* install an official yt-dlp release only after its checksum matches ([600702e](https://github.com/joaobispo2077/maxframe/commit/600702e3305268baebdc346a2e0c56d899a2ee3c))
* prefer a verified updated yt-dlp over the bundled copy ([1ce820f](https://github.com/joaobispo2077/maxframe/commit/1ce820f10d101537c50b50f6e4b1bc7a1da1024a))
* warn when yt-dlp is outdated and offer an in-app update ([7cb7afa](https://github.com/joaobispo2077/maxframe/commit/7cb7afab72308314c94972ce69b5bf08563adb06))

# [1.10.0](https://github.com/joaobispo2077/maxframe/compare/v1.9.1...v1.10.0) (2026-10-27)


### Features

* mask the Windows user and omit PATH from diagnostics ([dd8b044](https://github.com/joaobispo2077/maxframe/commit/dd8b04452d35180d30cfc095fb52750866b7d4d2))
* show a short download error and retry the same format ([e53e8af](https://github.com/joaobispo2077/maxframe/commit/e53e8af9dcdeae46c090a05b451735dd9bbf4bed))

## [1.9.1](https://github.com/joaobispo2077/maxframe/compare/v1.9.0...v1.9.1) (2026-10-25)


### Bug Fixes

* **e2e:** map the generic fixture mp4 as a video row ([f9fa8a2](https://github.com/joaobispo2077/maxframe/commit/f9fa8a23a7d498cf4e8d2e1450421a81c75f4045)), closes [#85](https://github.com/joaobispo2077/maxframe/issues/85)
* **e2e:** pass file URLs with --enable-file-urls to yt-dlp ([9d53786](https://github.com/joaobispo2077/maxframe/commit/9d53786dfb75d0108009e2c6f9b1d8f87c5a4d5e)), closes [#85](https://github.com/joaobispo2077/maxframe/issues/85)

# [1.9.0](https://github.com/joaobispo2077/maxframe/compare/v1.8.1...v1.9.0) (2026-10-25)


### Features

* **renderer:** add stable test ids for the AC15 GUI flow ([2a1e100](https://github.com/joaobispo2077/maxframe/commit/2a1e100378115bb758d665fe65b4e58f7682068c))
* **e2e:** gate yt-dlp on a local fixture in test mode ([d6462dd](https://github.com/joaobispo2077/maxframe/commit/d6462dd824076757644817933d95f4e5d3e4515d))

## [1.8.1](https://github.com/joaobispo2077/maxframe/compare/v1.8.0...v1.8.1) (2026-10-25)


### Bug Fixes

* measure every function body in the CRAP gate ([f289846](https://github.com/joaobispo2077/maxframe/commit/f289846fa251a2cb2e7900071801cf3ab9956d06))

# [1.8.0](https://github.com/joaobispo2077/maxframe/compare/v1.7.2...v1.8.0) (2026-10-24)


### Features

* **renderer:** clarify Analyze labels and link-count buttons ([f6af9be](https://github.com/joaobispo2077/maxframe/commit/f6af9be5468ec0c46ddb16894ea76a468b8e776c))
* **renderer:** clarify Queue status, chips, and empty state ([92f53a0](https://github.com/joaobispo2077/maxframe/commit/92f53a0f246704de900a5b01007c3b87d6e582b9))
* **renderer:** rewrite quality list and analyze error copy ([34b4651](https://github.com/joaobispo2077/maxframe/commit/34b4651d7b2dc675bb3875ad047abca671d1d328))
* **renderer:** standardize Canceled, diagnostics, and Settings copy ([08c1f93](https://github.com/joaobispo2077/maxframe/commit/08c1f93827699a47f777af503bfb640563bf710e))

## [1.7.2](https://github.com/joaobispo2077/maxframe/compare/v1.7.1...v1.7.2) (2026-10-21)


### Bug Fixes

* **deps:** bump bundled yt-dlp to 2026.08.19 ([b2acdd3](https://github.com/joaobispo2077/maxframe/commit/b2acdd3294f5371456905304b6062391d9a791b5))


## maxframe 1.7.2

Fixes downloads failing with `HTTP Error 403: Forbidden` in 1.7.1.

The yt-dlp bundled with the app was out of date, and YouTube stopped accepting it. This version ships a newer yt-dlp. If your downloads failed in 1.7.1, download 1.7.2 and try the same link again.

### Changed

- Bundled yt-dlp updated from 2026.03.17 to 2026.08.19.
- yt-dlp SHA-256: `66674953fe251b89f4d08c5f0e35e0728679bd67ab3d7d05c0562af101dd3e7a` (checked against the official `SHA2-256SUMS` for that release).

### Downloads

- Installer: `Maxframe-1.7.2-win-x64.exe`
- Portable: `Maxframe-1.7.2-portable-win-x64.exe`

The Windows .exe is not signed, so SmartScreen may warn you the first time you run it.

## [1.7.1](https://github.com/joaobispo2077/maxframe/compare/v1.7.0...v1.7.1) (2026-10-21)


### Bug Fixes

* **ci:** fail closed on develop with ci-readiness ([fdae415](https://github.com/joaobispo2077/maxframe/commit/fdae415de17fcfe941ef00f5454783afdb11518b))
* **ci:** record job status and retry a bad npm ci ([96a9d0b](https://github.com/joaobispo2077/maxframe/commit/96a9d0bf269011b5920486cbc25e2359361ac698))

# [1.7.0](https://github.com/joaobispo2077/maxframe/compare/v1.6.0...v1.7.0) (2026-06-09)


### Features

* **youtube:** add social-compatible MP4 policy module ([c747850](https://github.com/joaobispo2077/maxframe/commit/c747850463422b4d4f878195838d8ddd73ddd776))
* **youtube:** apply social MP4 recode flags in yt-dlp download ([d7371be](https://github.com/joaobispo2077/maxframe/commit/d7371be2f9f85981e77b57ae33c96a1750e27ea0))
* **ui:** clarify social-compatible AAC merge in quality rows ([e39b62d](https://github.com/joaobispo2077/maxframe/commit/e39b62d5c8a84fc6cc0c06c54aca315de8329335))
* **youtube:** prefer AAC audio in video-only MP4 selector ([b0da2e8](https://github.com/joaobispo2077/maxframe/commit/b0da2e802e5bf302aaa4932acd191c906a9b9b0f))
* **youtube:** probe ffmpeg for all MP4 download modes ([b19fc9d](https://github.com/joaobispo2077/maxframe/commit/b19fc9db7e2c55dd55b73f31a567191e7398a007))

# [1.6.0](https://github.com/joaobispo2077/maxframe/compare/v1.5.0...v1.6.0) (2026-06-05)


### Bug Fixes

* adjust button type ([533e439](https://github.com/joaobispo2077/maxframe/commit/533e439cb771fc1b69fb8860b19bf9880ebe1449))


### Features

* **brand:** add Resolution Ladder logo assets ([608f384](https://github.com/joaobispo2077/maxframe/commit/608f384bcf9ea55854c14919ea385fb5b4127cd5))
* **ui:** clarify analyze onboarding with tab-specific copy ([ca08541](https://github.com/joaobispo2077/maxframe/commit/ca08541f86c40b217a3713ef03992027c37dba96))
* **electron:** integrate frameless title bar with app canvas ([119f1e3](https://github.com/joaobispo2077/maxframe/commit/119f1e3e606caee1f0b0ee18f66e376eccacab33))
* **ui:** make logo navigate home and wire title bar insets ([478d94b](https://github.com/joaobispo2077/maxframe/commit/478d94b35fd606f2460e2879f1c0c3cd3dbab473))

# [1.5.0](https://github.com/joaobispo2077/maxframe/compare/v1.4.0...v1.5.0) (2026-06-05)


### Bug Fixes

* adjust test assertion ([fb8eaa1](https://github.com/joaobispo2077/maxframe/commit/fb8eaa105d3026866ccf61829aab9b12ca50ba0d))
* import missing type ([2e03667](https://github.com/joaobispo2077/maxframe/commit/2e036677a1aaa10812f241f999522f5ff5a05deb))
* **theme:** use Emotion keyframes for motion reveal styles ([001e1c8](https://github.com/joaobispo2077/maxframe/commit/001e1c8cd652b93d57967084c8b313552c453ba5))


### Features

* **ipc:** add batch outputDir and folder picker ([3fd8798](https://github.com/joaobispo2077/maxframe/commit/3fd8798984a9fbddf7e1c60a3dfcbe51f7243a48))
* **renderer:** add download queue panel ([1502418](https://github.com/joaobispo2077/maxframe/commit/1502418ddd4f3ca20bce14540ddb38a9828d531c))
* **renderer:** add preferences and download helper libs ([9100859](https://github.com/joaobispo2077/maxframe/commit/9100859d7bddbbd0f00737600937bd5eb40f868d))
* **theme:** add purple brand tokens and shared motion styles ([d9c7efb](https://github.com/joaobispo2077/maxframe/commit/d9c7efb4aaffd40d9c7f6c99ea915b301fef87aa))
* **download-queue:** add queue domain model ([0718867](https://github.com/joaobispo2077/maxframe/commit/0718867ba86c569c0961897d52c9dc4c76f168e6))
* **renderer:** add shared suggested filename helper ([e0a8371](https://github.com/joaobispo2077/maxframe/commit/e0a8371b9c4af0e25d3e6858fe54fdf6160977a5))
* **renderer:** add shell primitives and orchestration hooks ([a08c865](https://github.com/joaobispo2077/maxframe/commit/a08c86559ebff4a113edde80d08f4c81d8e2da6a))
* **domain:** add uploader to queue analysis snapshot ([6bbedef](https://github.com/joaobispo2077/maxframe/commit/6bbedef05447f7541250970a6075e53a5714faf2))
* **renderer:** add useQueueRunner serial orchestration ([2bcd9d6](https://github.com/joaobispo2077/maxframe/commit/2bcd9d6bc0f9a3cd8447cadd7a432760253bf1c9))
* **renderer:** extend queue reducer for runner actions ([8330cd3](https://github.com/joaobispo2077/maxframe/commit/8330cd3b8675e9e31730b8010d4b7523b23f739f))
* **renderer:** refactor app with tab IA and polish UX ([c41a5ec](https://github.com/joaobispo2077/maxframe/commit/c41a5ecbd0c5251fc0d880eac80383383eede24b))
* **renderer:** wire queue runner UI and analyze mutex ([6340eb0](https://github.com/joaobispo2077/maxframe/commit/6340eb0bf3e3e610f8c852f300720e4447c55929))

# [1.4.0](https://github.com/joaobispo2077/maxframe/compare/v1.3.1...v1.4.0) (2026-05-15)


### Features

* **application:** analyze via canonical URL with technical errors ([f9c1ddb](https://github.com/joaobispo2077/maxframe/commit/f9c1ddbcf523be2979dc898a7f1acfa0c32b9621))
* **domain:** canonical YouTube watch URL for yt-dlp ([aeeb405](https://github.com/joaobispo2077/maxframe/commit/aeeb4058b41e17cebe91fd7d5c94f0f288271bd0))
* **main:** use canonical YouTube URL for downloads ([0347909](https://github.com/joaobispo2077/maxframe/commit/0347909b9d31f306b6559475bf36bf9bc4ab38cf))
* **diagnostics:** yt-dlp version, error detail, and submitted URL ([7eb699e](https://github.com/joaobispo2077/maxframe/commit/7eb699ec3de43ef562d27be4fb9b50cda44f3876))

## [1.3.1](https://github.com/joaobispo2077/maxframe/compare/v1.3.0...v1.3.1) (2026-05-15)


### Bug Fixes

* **download:** stream yt-dlp progress on carriage returns ([e3de9ad](https://github.com/joaobispo2077/maxframe/commit/e3de9adee33a813dbf6627b435357bc2401dc929))

# [1.3.0](https://github.com/joaobispo2077/maxframe/compare/v1.2.0...v1.3.0) (2026-05-14)


### Bug Fixes

* **renderer:** migrate tsconfig paths off baseUrl ([fc41058](https://github.com/joaobispo2077/maxframe/commit/fc4105804a481543f739616bcebb3d42c58ded8b))
* **preload:** remove duplicate showItemInFolder export ([297190d](https://github.com/joaobispo2077/maxframe/commit/297190d345ed4baf8acede1c44e7450bee4adbaa))


### Features

* **ipc:** add app:show-item-in-folder channel ([5461357](https://github.com/joaobispo2077/maxframe/commit/54613572051bc1af3fd43e142038fb84f42e87ce))
* **ui:** resolution-first quality list and open-folder button on download banner ([ced754e](https://github.com/joaobispo2077/maxframe/commit/ced754eaacf1129d311115cff0360eb587d2b464))

# [1.2.0](https://github.com/joaobispo2077/maxframe/compare/v1.1.0...v1.2.0) (2026-04-26)


### Bug Fixes

* **bundle-binaries:** add getLogPath to MaxframeApi type and all test/Cypress mocks ([d276842](https://github.com/joaobispo2077/maxframe/commit/d276842ae38e3fb26c6bceb4b5f70bbc6e6a6382))
* **ui-identity:** show 0% during waiting stage instead of hiding percentage ([7e85b8b](https://github.com/joaobispo2077/maxframe/commit/7e85b8b6c3beed0e4e8de8137415f8265296ca82))


### Features

* **ui-identity:** extend InitialAppState with isPortable flag ([57a995f](https://github.com/joaobispo2077/maxframe/commit/57a995ff789473e5a0855adcd574792fc6616a82))
* **bundle-binaries:** pass --ffmpeg-location to yt-dlp so bundled ffmpeg is always used for merge and audio extraction ([bed3d76](https://github.com/joaobispo2077/maxframe/commit/bed3d76e1763d5bc006f423e1a0d05ded6c1da14))
* **ui-identity:** replace Vite favicon with Maxframe logo and fix HTML title ([ed428f2](https://github.com/joaobispo2077/maxframe/commit/ed428f2399ee83ee6364427534e970f3163b7bf7))
* **ui-identity:** set Maxframe window title, remove native menu, load app icon ([12dff68](https://github.com/joaobispo2077/maxframe/commit/12dff681177011169b6bea71fb05cc33de644c1e))
* **bundle-binaries:** show debug log file path with copy button in Settings when debug mode is on ([cdc9bac](https://github.com/joaobispo2077/maxframe/commit/cdc9bac387d615a689f9211394c6a9b23bc41e4d))
* **ui-identity:** show Portable badge and add entry animations for quality list and progress card ([18c111d](https://github.com/joaobispo2077/maxframe/commit/18c111d1c833ab4333e189a07b3cc8a006aa7a76))

# [1.1.0](https://github.com/joaobispo2077/maxframe/compare/v1.0.1...v1.1.0) (2026-04-26)

### Bug Fixes

- **cypress:** add [@src](https://github.com/src) alias to Cypress Vite config so renderer components resolve domain imports ([0f66911](https://github.com/joaobispo2077/maxframe/commit/0f6691149c87a16e839cbac9ca63b9dbbbde5b19))
- **ci:** align size-limit workflow with develop/release flow ([73d7e2d](https://github.com/joaobispo2077/maxframe/commit/73d7e2de83c5231da2b4e499d8c07acd1f0c24c0))
- **portable:** correct electron-builder portable config key and compile script target syntax ([50b1594](https://github.com/joaobispo2077/maxframe/commit/50b159453822e86e9427b9cfd6c30f0b5485a03f))
- **renderer:** include outputMode in HomePage downloads ([2c9f56e](https://github.com/joaobispo2077/maxframe/commit/2c9f56e27292e0784a93b8df522a1c4d3796a54d))
- **typescript:** resolve tsconfig deprecation noise in editor ([187c6d0](https://github.com/joaobispo2077/maxframe/commit/187c6d0d33ed43c9bb44e3466c64980114dc5535))
- **infra:** set yt-dlp cwd to output directory to avoid temp files in project root ([7aa6e63](https://github.com/joaobispo2077/maxframe/commit/7aa6e63fca3bb371f6ebc34f0aac521b0058e350))
- **build:** use customUnInstall macro for NSIS uninstall hook ([79eebd4](https://github.com/joaobispo2077/maxframe/commit/79eebd4979c864acbdfd59574b6fe99b7bc85f26))

### Features

- **domain:** add audio quality ranking policy ([de68b33](https://github.com/joaobispo2077/maxframe/commit/de68b33faaf8513b149940b9a8df24a7719c32fb))
- **diagnostics:** add debug mode with diagnostic panel and log file ([341af2e](https://github.com/joaobispo2077/maxframe/commit/341af2e86648693bdc0d287520088e9ba556f428))
- **renderer:** add DownloadProgressCard and AnalyzingIndicator components ([7a2693e](https://github.com/joaobispo2077/maxframe/commit/7a2693efb0e3b7f5e7c4102bd1c77554f936e6ad))
- **infra:** add MP3 output mode to format selector, yt-dlp runner and filename builder ([54200b1](https://github.com/joaobispo2077/maxframe/commit/54200b17920672927c313d8d093a5b6591238348))
- **ui:** add output format selector with MP3 audio-only and MP4 best-video flows ([f92eeb5](https://github.com/joaobispo2077/maxframe/commit/f92eeb59eaca886018dddf49a8bdd9c598483179))
- **ipc:** add outputMode to download request and branch MP3/MP4 handler ([f5eac9a](https://github.com/joaobispo2077/maxframe/commit/f5eac9a00a2f7074ff34d468fe4a9ea7af928820))
- **renderer:** add useDownloadProgress hook with 800ms done-flash and cancel support ([a400dd4](https://github.com/joaobispo2077/maxframe/commit/a400dd494b495c440cf6b179874fd4aa3db65426))
- **domain:** add yt-dlp progress line parser with stage detection ([fdd8b8a](https://github.com/joaobispo2077/maxframe/commit/fdd8b8ad51419d7add6c6079fd86a55ac00f70b9))
- **infra:** enrich metadata gateway with title, uploader and audio streams ([c483b6b](https://github.com/joaobispo2077/maxframe/commit/c483b6befa67e2499d66861b9f2eab25c4fa24a1))
- **app:** extend AnalyzeVideoUrlUseCase with title, uploader and audio qualities ([6cde15e](https://github.com/joaobispo2077/maxframe/commit/6cde15ef713f6e328fd2718f5e902db7824a08ed))
- **portable:** redirect userData to exe dir and disable auto-updater in portable mode ([de8fd97](https://github.com/joaobispo2077/maxframe/commit/de8fd97750ce45e2bf390ba38d0bbbe9d26b1141))
- **renderer:** replace raw progress log with structured DownloadProgressCard and AnalyzingIndicator ([7c10968](https://github.com/joaobispo2077/maxframe/commit/7c10968b6981a4e68b06b9c07717ef8a7f2a9fcf))

## [1.0.1](https://github.com/joaobispo2077/maxframe/compare/v1.0.0...v1.0.1) (2026-04-26)

### Bug Fixes

- **smoke:** handle empty args in fallback launch ([9ee3228](https://github.com/joaobispo2077/maxframe/commit/9ee3228b48ea08f0707e1a4ac20ee307366b9bfc))
- **smoke:** harden Windows installer gate with diagnostics ([582b156](https://github.com/joaobispo2077/maxframe/commit/582b156e10654616134227253390476f6c766a7e))
- **smoke:** make Windows app launch check CI-safe ([b3499a7](https://github.com/joaobispo2077/maxframe/commit/b3499a77b4546ef36812b2cf4d45a7a0ac052e25))
- **build:** shrink packaged payload and add PR size reporting ([b1483c9](https://github.com/joaobispo2077/maxframe/commit/b1483c9feb89dec8ec08605725180fec66fa61e4))
- **release:** stabilize Windows smoke installer execution ([cacb4c2](https://github.com/joaobispo2077/maxframe/commit/cacb4c2c58fd61979a180dbd7afb40e4ebdf3921))

# 1.0.0 (2026-04-25)

### Bug Fixes

- **release:** add on-demand installer smoke workflow and harden smoke script ([6713398](https://github.com/joaobispo2077/maxframe/commit/67133988327073b56b4ba73fed9b5c68bcd1b062))
- **release:** document token source differences in workflow ([86f4ea7](https://github.com/joaobispo2077/maxframe/commit/86f4ea779085ebae776b746fd73d3130b6d70423))
- **ci:** guard maxframeApi in download progress hook; align Stryker break threshold ([3cab053](https://github.com/joaobispo2077/maxframe/commit/3cab0537c4e54dc98672d2e086f189298608aa45))
- **lint:** ignore stryker temp sandbox files ([0a60a31](https://github.com/joaobispo2077/maxframe/commit/0a60a31c01a39d0433296ecfd9796c8f90624e31))
- **renderer:** improve text and surface contrast on dark shell ([ddcd6fc](https://github.com/joaobispo2077/maxframe/commit/ddcd6fc5f9bc9e8db50686a539df791467b85397))
- **ci:** run Vitest coverage via workspace script ([90a7ab2](https://github.com/joaobispo2077/maxframe/commit/90a7ab27ae5809c28573b84ef90c3abbc226de98))
- **renderer:** silence TS6 baseUrl deprecation in build config ([d5e1e34](https://github.com/joaobispo2077/maxframe/commit/d5e1e3488dd9d7fb792cd9f37997e89ad3833f4f))
- **testing:** stabilize ffmpeg bundled test and narrow mutation scope ([b6c90f7](https://github.com/joaobispo2077/maxframe/commit/b6c90f7fc72a2f36503e97d52b5a7ee64de34e7f))

### Features

- **app:** add analyze flow through ipc and renderer ([c531034](https://github.com/joaobispo2077/maxframe/commit/c53103429af92fc7c9edd43ab21f95b3d15b2832))
- **domain:** add quality ranking core and project constitution ([eeabeb3](https://github.com/joaobispo2077/maxframe/commit/eeabeb31b19b4073fed70ac7f3b30c38b2ee47f6))
- **renderer:** add Settings page shell and in-app navigation ([ec173ba](https://github.com/joaobispo2077/maxframe/commit/ec173badad8c7d3ea71c68fc9c3ee91d34037302))
- **core:** add VideoUrl validation and typed analyze errors ([d89d316](https://github.com/joaobispo2077/maxframe/commit/d89d31668ee0dafd68f1995c55834039477ed324))
- **metadata:** analyze YouTube formats with yt-dlp ([afca71a](https://github.com/joaobispo2077/maxframe/commit/afca71a72b8132c9c8ad52d2465933db2096dc41))
- bootstrap maxframe foundation with clean architecture and testing ([f916b26](https://github.com/joaobispo2077/maxframe/commit/f916b26c4d0a0038e6f502e6db890bb31b90eef3))
- **ipc:** download progress channel and cancel ([b824838](https://github.com/joaobispo2077/maxframe/commit/b8248381e8a37c626c8019cb8dd5f0f814441e8c))
- **ui:** download progress log, cancel, and tests ([81bf6cf](https://github.com/joaobispo2077/maxframe/commit/81bf6cf65adbb6cecec3bc7fe5b6ee7163ebac04))
- download progress, analyze flow, and yt-dlp integration updates ([094b8ea](https://github.com/joaobispo2077/maxframe/commit/094b8ea8c8236d45c434e54db8a764bfbd853bf2))
- **video-pipeline:** ffmpeg preflight, output paths, Chakra shell, docs ([f77536d](https://github.com/joaobispo2077/maxframe/commit/f77536d6693d9f6c371abeb0920ff12b7c33aa38))
- **build:** optional yt-dlp in extraResources and resolver paths ([f050f1f](https://github.com/joaobispo2077/maxframe/commit/f050f1f2998cb5826126f2bc7af641fd1c323f1f))
- **analyze:** parse YouTube video id and surface it in results ([5cb7b5e](https://github.com/joaobispo2077/maxframe/commit/5cb7b5e57f79e529f1dcac28a8fc19495973f002))
- **download:** stream yt-dlp with progress and optional cancel ([bd09e0e](https://github.com/joaobispo2077/maxframe/commit/bd09e0e4464e1234197a8ce6f36fdaaad8bc3b08))
- **ui:** transparency for quality list and vs-best compare ([0c601b9](https://github.com/joaobispo2077/maxframe/commit/0c601b977eb55ea339a1e796317e527305cd6726)), closes [#1](https://github.com/joaobispo2077/maxframe/issues/1)
- **download:** yt-dlp merge download via IPC and save dialog ([0fd67c1](https://github.com/joaobispo2077/maxframe/commit/0fd67c11f769874e690b7449c7349d5c005ba38d))

# Changelog

All notable changes to this project will be documented in this file.

Releases are automated with [semantic-release](https://github.com/semantic-release/semantic-release) on pushes to the `release` branch.

## [Unreleased]

Initial changelog placeholder; release notes will be appended here by semantic-release.
