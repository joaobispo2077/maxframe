import { spawnSync } from 'node:child_process';
import { selectWindowsRust, windowsTarget } from './windows-rust.mjs';

selectWindowsRust();
const target = process.platform === 'win32' ? ['--target', windowsTarget] : [];
for (const args of [
  ['scripts/tauri-media.mjs', '--download'],
  [
    'node_modules/@tauri-apps/cli/tauri.js',
    'dev',
    ...target,
    ...process.argv.slice(2),
  ],
]) {
  const child = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
}
