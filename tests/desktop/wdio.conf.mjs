import {
  launchApp,
  stopApp,
  debuggerAddress,
  debugPort as nativePort,
} from './webview.mjs';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createMediaFixture, recordDesktop } from './fixtures.mjs';

const projectRoot = fileURLToPath(new URL('../..', import.meta.url));
const stage = process.env.MAXFRAME_DESKTOP_SUITE ?? 'core';
const suite = {
  core: ['core'],
  full: ['core', 'full'],
  installer: ['installer'],
  portable: ['portable'],
  live: ['live'],
}[stage];

if (!suite) throw new Error(`Unsupported Windows desktop suite: ${stage}`);
const runsFixture = stage === 'core' || stage === 'full';
const target = 'src-tauri/target/x86_64-pc-windows-msvc/debug/maxframe.exe';
const binary =
  process.env.MAXFRAME_DESKTOP_BINARY ?? (runsFixture ? target : '');
if (!binary)
  throw new Error(
    'Set MAXFRAME_DESKTOP_BINARY to the exact packaged executable',
  );

const artifacts = resolve(
  projectRoot,
  process.env.MAXFRAME_DESKTOP_RESULTS ?? 'reports/desktop',
);
const results = join(artifacts, 'cases.json');
const driverDirectory = resolve(projectRoot, 'src-tauri/target/webdriver/bin');
const hostname = '127.0.0.1';
const port = Number(process.env.MAXFRAME_WEBDRIVER_PORT ?? 4444);

if (
  port === nativePort ||
  [port, nativePort].some(
    (number) => !Number.isInteger(number) || number < 1024 || number > 65535,
  )
) {
  throw new Error(
    'The Tauri and Microsoft WebDriver ports must be valid and distinct',
  );
}

let fixture;
let stopRecording;
let driver;

function ensureAvailable(number) {
  const probe = createServer();
  return new Promise((ready, reject) => {
    probe.once('error', reject);
    probe.listen(number, hostname, () => probe.close(ready));
  });
}

function isListening(number) {
  return new Promise((complete) => {
    const socket = createConnection(number, hostname);
    socket.once('connect', () => {
      socket.destroy();
      complete(true);
    });
    socket.once('error', () => complete(false));
  });
}

async function startDriver() {
  await Promise.all([ensureAvailable(port), ensureAvailable(nativePort)]);
  driver = spawn(
    join(driverDirectory, 'msedgedriver.exe'),
    ['--port=' + port],
    { stdio: 'inherit', windowsHide: true },
  );
  let failure;
  driver.on('error', (error) => {
    failure = error;
  });
  for (let attempt = 0; attempt < 75; attempt += 1) {
    if (failure) throw failure;
    if (driver.exitCode !== null) {
      throw new Error(`msedgedriver exited with code ${driver.exitCode}`);
    }
    if (await isListening(port)) return;
    await delay(200);
  }
  throw new Error('msedgedriver never opened its local WebDriver port');
}

async function cleanup() {
  driver?.kill();
  try {
    await stopRecording?.();
  } finally {
    await fixture?.close();
  }
}

export const config = {
  runner: 'local',
  specs: suite.map((name) => `./${name}.spec.ts`),
  maxInstances: 1,
  hostname,
  port,
  path: '/',
  capabilities: [
    {
      // Attach to the existing target. Older drivers open about:blank in
      // another window when given the WebView2 launch capability.
      browserName: 'MicrosoftEdge',
      'wdio:enforceWebDriverClassic': true,
      'ms:edgeChromium': true,
      'ms:edgeOptions': { debuggerAddress },
    },
  ],
  framework: 'mocha',
  reporters: ['spec'],
  logLevel: 'warn',
  waitforTimeout: 15_000,
  connectionRetryCount: 0,
  mochaOpts: { timeout: stage === 'live' ? 180_000 : 60_000 },
  beforeSession: launchApp,
  async before(_capabilities, _specs, browser) {
    await browser.switchWindow(
      /^(https?:\/\/(tauri\.localhost|127\.0\.0\.1:1420)|tauri:\/\/localhost)\//u,
    );
  },
  afterSession: stopApp,
  async onPrepare() {
    await mkdir(artifacts, { recursive: true });
    const summary = process.env.MAXFRAME_DESKTOP_PACKAGE_SHA256
      ? {
          artifact: process.env.MAXFRAME_DESKTOP_PACKAGE_ARTIFACT,
          sha256: process.env.MAXFRAME_DESKTOP_PACKAGE_SHA256,
          bytes: Number(process.env.MAXFRAME_DESKTOP_PACKAGE_BYTES),
        }
      : {};
    await writeFile(results, JSON.stringify({ cases: [], summary }));
    try {
      if (runsFixture) {
        fixture = await createMediaFixture();
        process.env.MAXFRAME_TEST_MEDIA_ORIGIN = fixture.origin;
        process.env.MAXFRAME_TEST_PROFILE = fixture.profile;
        process.env.MAXFRAME_TEST_OUTPUT = fixture.output;
        process.env.MAXFRAME_TEST_DIALOG_FOLDER = fixture.dialogFolder;
        if (
          process.env.GITHUB_ACTIONS === 'true' ||
          process.env.MAXFRAME_RECORD_DESKTOP === '1'
        ) {
          stopRecording = await recordDesktop(join(artifacts, 'recording'));
        }
      }
      process.env.MAXFRAME_TEST_APP = resolve(projectRoot, binary);
      const profile =
        fixture?.profile ??
        (stage === 'live'
          ? artifacts
          : stage === 'portable'
            ? join(dirname(process.env.MAXFRAME_TEST_APP), 'MaxframeData')
            : undefined);
      if (profile) {
        // EdgeDriver otherwise supplies a temporary user-data folder on every launch.
        process.env.MAXFRAME_WEBVIEW_PROFILE = join(profile, 'webview');
      }
      await startDriver();
    } catch (error) {
      await cleanup();
      throw error;
    }
  },
  async afterTest(test, _context, outcome) {
    const id = /^(UI|WIN)-\d{2}\b/u.exec(test.title)?.[0];
    if (!id) return;
    const data = JSON.parse(await readFile(results, 'utf8'));
    data.cases.push({
      id,
      title: test.title,
      status: outcome.passed ? 'pass' : 'fail',
      assertions: outcome.error ? [outcome.error.message] : [],
    });
    await writeFile(results, JSON.stringify(data, null, 2));
  },
  async onComplete() {
    await cleanup();
  },
};
