import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const tauriCli = fileURLToPath(
  import.meta.resolve('@tauri-apps/cli/tauri.js'),
);

export const windowsTarget = 'x86_64-pc-windows-msvc';

export function selectWindowsRust() {
  if (process.platform !== 'win32') return;
  const rust = spawnSync('rustc', ['-vV'], { encoding: 'utf8' });
  if (rust.stdout?.includes(`host: ${windowsTarget}`)) return;

  const installed = spawnSync(
    'rustup',
    ['which', '--toolchain', `stable-${windowsTarget}`, 'cargo'],
    { encoding: 'utf8' },
  );
  const local = resolve('src-tauri/target/local-toolchain/rustup/toolchains');
  const candidates = [];
  if (installed.status === 0) candidates.push(dirname(installed.stdout.trim()));
  if (existsSync(local)) {
    for (const name of readdirSync(local).sort().reverse()) {
      if (name.endsWith(windowsTarget))
        candidates.push(join(local, name, 'bin'));
    }
  }
  const bin = candidates.find((dir) =>
    ['rustc.exe', 'cargo.exe'].every((file) => existsSync(join(dir, file))),
  );
  if (!bin) {
    throw new Error(
      `Install Rust for Windows with rustup toolchain install stable-${windowsTarget} and the Visual Studio C++ build tools.`,
    );
  }
  process.env.PATH = bin + delimiter + process.env.PATH;
}
