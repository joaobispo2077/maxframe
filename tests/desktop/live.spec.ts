import { mkdir, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { browser, $, expect } from '@wdio/globals';

import { enqueue, openHistory, resetApp, start, verifyMedia } from './app.js';

describe('Live YouTube download', () => {
  for (const mode of ['mp4', 'mp3']) {
    it(`saves a playable ${mode} through the desktop queue`, async () => {
      const url = process.env.MAXFRAME_LIVE_URL;
      if (!url)
        throw new Error('Set MAXFRAME_LIVE_URL to a short YouTube video');
      const output = resolve(
        '../..',
        process.env.MAXFRAME_DESKTOP_RESULTS!,
        mode,
      );
      await mkdir(output, { recursive: true });
      await resetApp(output);
      await $('#output-format').selectByAttribute('value', mode);
      await enqueue(url);
      await start();
      await openHistory();
      await browser.waitUntil(
        async () => {
          const body = await $('body').getText();
          if (/failed/i.test(body)) throw new Error(body);
          return body.includes('Complete');
        },
        { timeout: 120_000 },
      );
      const files = (await readdir(output)).filter((file) =>
        file.endsWith('.' + mode),
      );
      expect(files).toHaveLength(1);
      await verifyMedia(join(output, files[0]));
    });
  }
});
