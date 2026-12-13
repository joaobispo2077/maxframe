import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { selectWindowsRust, windowsTarget as target } from './windows-rust.mjs';

const mode = process.argv[2];
if (!['installer', 'portable', 'test'].includes(mode)) {
  throw new Error('Choose the installer, portable or test build');
}
if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('Run the x64 Windows build on Windows with x64 Node');
}

function run(script, args = []) {
  const result = spawnSync(process.execPath, [resolve(script), ...args], {
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${script} returned ${result.status ?? result.signal}`);
}

selectWindowsRust();
run('scripts/tauri-media.mjs', ['--download']);
const options = {
  installer: ['--config', 'src-tauri/tauri.bundle.json', '--bundles', 'nsis'],
  portable: ['--no-bundle', '--features', 'portable'],
  test: ['--debug', '--no-bundle', '--features', 'desktop-test-fixtures'],
};
run('node_modules/@tauri-apps/cli/tauri.js', [
  'build',
  '--target',
  target,
  ...options[mode],
]);

if (mode !== 'test') {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const releaseDir = join('src-tauri', 'target', target, 'release');
  await mkdir('dist', { recursive: true });
  if (mode === 'installer') {
    const bundleDir = join(releaseDir, 'bundle', 'nsis');
    const installer = (await readdir(bundleDir)).filter(
      (name) => name.includes(`_${version}_`) && name.endsWith('-setup.exe'),
    );
    if (installer.length !== 1)
      throw new Error(`Expected one NSIS installer in ${bundleDir}`);
    await copyFile(
      join(bundleDir, installer[0]),
      join('dist', `Maxframe-${version}-win-x64.exe`),
    );
  } else {
    await copyFile(
      join(releaseDir, 'maxframe.exe'),
      join('dist', `Maxframe-${version}-portable-win-x64.exe`),
    );
  }
}
