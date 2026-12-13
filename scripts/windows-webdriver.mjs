import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const driver = resolve('src-tauri/target/webdriver/bin/msedgedriver.exe');
const tauriDriverRoot = resolve('src-tauri/target/webdriver');
if (process.platform !== 'win32')
  throw new Error('The Maxframe desktop suite currently runs on Windows');

const versions = [];
for (const directory of new Set([
  process.env['ProgramFiles(x86)'],
  process.env.ProgramFiles,
  process.env.LOCALAPPDATA,
])) {
  if (!directory) continue;
  const application = join(
    directory,
    'Microsoft',
    'EdgeWebView',
    'Application',
  );
  const entries = await readdir(application).catch(() => []);
  for (const version of entries.filter((entry) =>
    /^\d+\.\d+\.\d+\.\d+$/u.test(entry),
  )) {
    if (
      await access(join(application, version, 'msedgewebview2.exe')).then(
        () => true,
        () => false,
      )
    )
      versions.push(version);
  }
}
const version = versions.sort((a, b) =>
  b.localeCompare(a, 'en', { numeric: true }),
)[0];
if (!version) throw new Error('Microsoft Edge WebView2 Runtime was not found');

async function driverVersion(executable) {
  return run(executable, ['--version'], { windowsHide: true })
    .then(({ stdout }) => /\b\d+\.\d+\.\d+\.\d+\b/u.exec(stdout)?.[0])
    .catch(() => undefined);
}

const build = (value) => value?.split('.').slice(0, 3).join('.');
if (build(await driverVersion(driver)) !== build(version)) {
  const directory = await mkdtemp(join(tmpdir(), 'maxframe-edgedriver-'));
  try {
    const zip = join(directory, 'edgedriver.zip');
    const origin = 'https://msedgedriver.microsoft.com';
    const download = (release) =>
      fetch(`${origin}/${release}/edgedriver_win64.zip`, {
        signal: AbortSignal.timeout(120_000),
      });
    let response = await download(version);
    if (response.status === 404) {
      const major = version.split('.')[0];
      const latest = await fetch(`${origin}/LATEST_RELEASE_${major}`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (latest.ok) {
        const release = (await latest.text()).trim();
        if (
          /^\d+\.\d+\.\d+\.\d+$/u.test(release) &&
          build(release) === build(version)
        ) {
          response = await download(release);
        }
      }
    }
    if (!response.ok || !response.body) {
      throw new Error(
        `Could not get Microsoft Edge WebDriver ${version}: HTTP ${response.status}`,
      );
    }
    await pipeline(Readable.fromWeb(response.body), createWriteStream(zip));
    await run('tar.exe', ['-xf', zip, '-C', directory, 'msedgedriver.exe'], {
      windowsHide: true,
    });
    await mkdir(dirname(driver), { recursive: true });
    await copyFile(join(directory, 'msedgedriver.exe'), driver);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
console.log(`Microsoft Edge WebDriver ${version}`);

if (
  !(await access(join(tauriDriverRoot, 'bin', 'tauri-driver.exe')).then(
    () => true,
    () => false,
  ))
) {
  await run(
    'cargo.exe',
    [
      'install',
      'tauri-driver',
      '--version',
      '2.2.0',
      '--locked',
      '--root',
      tauriDriverRoot,
    ],
    {
      timeout: 300_000,
      windowsHide: true,
    },
  );
}
