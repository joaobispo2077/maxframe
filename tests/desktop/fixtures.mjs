import { execFile, spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const ffmpeg = fileURLToPath(
  new URL('../../src-tauri/binaries/ffmpeg.exe', import.meta.url),
);

export async function createMediaFixture(encoder = ffmpeg) {
  // The Windows folder picker expands short paths such as RUNNER~1.
  const temporaryDirectory = await realpath(tmpdir());
  const root = resolve(
    await mkdtemp(join(temporaryDirectory, 'maxframe-e2e-')),
  );
  if (dirname(root) !== temporaryDirectory) {
    throw new Error('The desktop fixture is outside the temporary directory.');
  }
  const removeFixture = () =>
    rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  const output = join(root, 'downloads');
  const profile = join(root, 'profile');
  const dialogFolder = join(root, 'folder chosen in dialog');
  try {
    await Promise.all([mkdir(output), mkdir(profile), mkdir(dialogFolder)]);
    await run(
      encoder,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=s=320x180:r=24',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:sample_rate=44100',
        '-t',
        '8',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-g',
        '24',
        '-sc_threshold',
        '0',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-hls_time',
        '1',
        '-hls_list_size',
        '0',
        '-hls_segment_filename',
        'clip-%d.ts',
        'variant.m3u8',
      ],
      { cwd: root, timeout: 30_000, windowsHide: true },
    );

    const server = createServer(async (request, response) => {
      const match = /^\/(fast|slow|error)\.m3u8$/u.exec(request.url);
      if (match) {
        const speed = match[1];
        if (speed === 'error') {
          response.writeHead(404).end('Requested fixture is unavailable');
          return;
        }
        // A master playlist lets yt-dlp observe real format metadata.
        response.writeHead(200, {
          'Content-Type': 'application/vnd.apple.mpegurl',
        });
        response.end(
          `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=250000,RESOLUTION=320x180,FRAME-RATE=24.000,CODECS="avc1.42e01e,mp4a.40.2"\n/${speed}/variant.m3u8\n`,
        );
        return;
      }
      const media = /^\/(fast|slow)\/(variant\.m3u8|clip-\d+\.ts)$/u.exec(
        request.url,
      );
      if (!media) {
        response.writeHead(404).end();
        return;
      }
      if (media[1] === 'slow' && media[2].endsWith('.ts')) await delay(1200);
      if (response.destroyed) return;
      response.setHeader(
        'Content-Type',
        media[2].endsWith('.ts')
          ? 'video/mp2t'
          : 'application/vnd.apple.mpegurl',
      );
      const file = createReadStream(join(root, media[2]));
      response.on('close', () => file.destroy());
      file.on('error', () => response.destroy());
      file.pipe(response);
    });
    await new Promise((complete, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', complete);
    });
    return {
      origin: `http://127.0.0.1:${server.address().port}`,
      output,
      profile,
      dialogFolder,
      async close() {
        await new Promise((complete) => {
          server.close(complete);
          server.closeAllConnections();
        });
        await removeFixture();
      },
    };
  } catch (error) {
    await removeFixture();
    throw error;
  }
}

export async function recordDesktop(directory) {
  await mkdir(directory, { recursive: true });
  const log = createWriteStream(join(directory, 'capture.log'));
  const recording = join(directory, 'windows-desktop.mp4');
  const child = spawn(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'warning',
      '-f',
      'gdigrab',
      '-framerate',
      '10',
      '-i',
      'desktop',
      '-vf',
      "scale=-2:'min(720,ih)'",
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-movflags',
      '+faststart',
      '-y',
      recording,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true },
  );
  child.stderr.pipe(log);
  child.stdin.on('error', () => {});
  const stopped = new Promise((complete) => {
    child.once('error', (error) => {
      log.end(String(error));
      complete(1);
    });
    child.once('close', (code) => complete(code));
  });
  return async () => {
    child.stdin.end('q\n');
    const deadline = setTimeout(() => child.kill(), 10_000);
    try {
      const code = await stopped;
      const playable =
        code === 0 && (await stat(recording).catch(() => undefined))?.size;
      if (!playable) {
        await rm(recording, { force: true });
        console.warn(`Desktop recording exited with ${code}. See capture.log.`);
      }
    } finally {
      clearTimeout(deadline);
    }
  };
}
