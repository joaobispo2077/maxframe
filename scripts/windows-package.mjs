import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, appendFile, mkdtemp, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const [mode, artifactDir] = process.argv.slice(2);
if (
  process.platform !== 'win32' ||
  !['installer', 'portable'].includes(mode) ||
  !artifactDir
) {
  throw new Error(
    'Run windows-package.mjs <installer|portable> <artifact-directory> on Windows',
  );
}

const portable = mode === 'portable';
const files = (await readdir(artifactDir)).filter(
  (file) =>
    /-win-x64\.exe$/u.test(file) &&
    /-portable-win-x64\.exe$/u.test(file) === portable,
);
if (files.length !== 1)
  throw new Error(`Expected one ${mode} executable in ${artifactDir}`);

const artifact = resolve(artifactDir, files[0]);
const digest = createHash('sha256');
for await (const block of createReadStream(artifact)) digest.update(block);
const checksum = digest.digest('hex');
let binary = artifact;
if (!portable) {
  const destination = await mkdtemp(join(tmpdir(), 'maxframe-installer-'));
  await run(artifact, ['/S', `/D=${destination}`], {
    timeout: 120_000,
    windowsHide: true,
    windowsVerbatimArguments: true,
  });
  binary = join(destination, 'maxframe.exe');
}
await access(binary);
await run(binary, ['--verify-bundled-media'], {
  timeout: 45_000,
  windowsHide: true,
});
const { size } = await stat(artifact);
const report = `binary=${binary}\nartifact=${files[0]}\nsha256=${checksum}\nbytes=${size}\n`;
if (process.env.GITHUB_OUTPUT)
  await appendFile(process.env.GITHUB_OUTPUT, report);
console.log(report.trimEnd());
