import { execFile, spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

import {
  downloadBundledYtdlp,
  sha256OfBytes,
  YT_DLP_SHA256,
} from './download-bundled-yt-dlp.mjs';

const run = promisify(execFile);
const ffmpegUrl =
  'https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-gpl.zip';

async function exists(file) {
  return access(file).then(
    () => true,
    () => false,
  );
}

async function download(url, file) {
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok || !response.body) {
    throw new Error(`Could not download ${url}: HTTP ${response.status}`);
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(file));
}

async function extractFfmpeg(zip, output) {
  const { stdout } = await run('tar.exe', ['-tf', zip]);
  const members = stdout
    .split(/\r?\n/u)
    .filter((entry) => /\/bin\/ffmpeg\.exe$/iu.test(entry));
  if (members.length !== 1) {
    throw new Error('Expected exactly one ffmpeg.exe in the FFmpeg archive');
  }
  const child = spawn('tar.exe', ['-xOf', zip, members[0]], {
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  });
  const exit = new Promise((resolveExit, reject) => {
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolveExit();
      else reject(new Error(`FFmpeg archive extraction returned ${code}`));
    });
  });
  await Promise.all([exit, pipeline(child.stdout, createWriteStream(output))]);
}

const temporary = await mkdtemp(join(tmpdir(), 'maxframe-media-'));
const directory = resolve('src-tauri/binaries');
const allowDownload = process.argv.includes('--download');

async function usable(file, name) {
  if (!(await exists(file))) return false;
  return (
    !allowDownload ||
    name !== 'yt-dlp' ||
    sha256OfBytes(await readFile(file)) === YT_DLP_SHA256
  );
}

try {
  await mkdir(directory, { recursive: true });
  for (const name of ['yt-dlp', 'ffmpeg']) {
    const target = join(directory, `${name}.exe`);
    if (await usable(target, name)) continue;

    const provided = resolve('buildResources', name, `${name}.exe`);
    if (await usable(provided, name)) {
      await copyFile(provided, target);
      continue;
    }
    if (!allowDownload) {
      throw new Error(
        `Missing ${provided}. Run npm run desktop:media -- --download.`,
      );
    }

    if (name === 'ffmpeg') {
      const zip = join(temporary, 'ffmpeg.zip');
      const media = join(temporary, 'ffmpeg.exe');
      await download(ffmpegUrl, zip);
      await extractFfmpeg(zip, media);
      await copyFile(media, target);
    } else {
      await downloadBundledYtdlp({ repoRoot: temporary });
      await copyFile(
        join(temporary, 'buildResources', name, `${name}.exe`),
        target,
      );
    }
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
