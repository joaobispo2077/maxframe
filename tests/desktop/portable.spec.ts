import { execFile } from 'node:child_process';
import { access, readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import { browser, $, expect } from '@wdio/globals';

import { createMediaFixture } from './fixtures.mjs';

const run = promisify(execFile);

import { launchApp } from './webview.mjs';

describe('Release portable executable', () => {
  it('WIN-05 launches directly and persists settings next to the executable', async () => {
    const binary = process.env.MAXFRAME_DESKTOP_BINARY;
    if (!binary)
      throw new Error('The packaged portable executable was not provided');
    await expect($('#unified-queue-urls')).toBeDisplayed({ wait: 20_000 });
    await $('button=Settings').click();
    await $('#default-output-format').selectByAttribute('value', 'mp3');
    await launchApp();
    await browser.reloadSession();
    await expect($('#output-format')).toHaveValue('mp3', { wait: 20_000 });
    const data = join(dirname(binary), 'MaxframeData');
    await access(data);
    const mediaRoot = join(data, 'media');
    const versions = (await readdir(mediaRoot, { withFileTypes: true })).filter(
      (entry) => entry.isDirectory(),
    );
    expect(versions).toHaveLength(1);
    const tools = join(mediaRoot, versions[0].name);
    const ffmpeg = join(tools, 'ffmpeg.exe');
    const fixture = await createMediaFixture(ffmpeg);
    try {
      const output = join(fixture.output, 'portable.mp4');
      await run(
        join(tools, 'yt-dlp.exe'),
        [
          '--ignore-config',
          '--ffmpeg-location',
          tools,
          '--remux-video',
          'mp4',
          '-o',
          output,
          `${fixture.origin}/fast.m3u8`,
        ],
        { timeout: 30_000, windowsHide: true },
      );
      expect((await stat(output)).size).toBeGreaterThan(1000);
      await run(ffmpeg, ['-v', 'error', '-i', output, '-f', 'null', '-'], {
        timeout: 20_000,
        windowsHide: true,
      });
    } finally {
      await fixture.close();
    }
  });
});
