import { mkdtemp, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { $, expect } from '@wdio/globals';

import { enqueue, openHistory, resetApp, start, verifyMedia } from './app.js';

describe('Live YouTube download', () => {
  for (const mode of ['mp4', 'mp3']) {
    it(`saves a playable ${mode} through the desktop queue`, async () => {
      const url = process.env.MAXFRAME_LIVE_URL;
      if (!url)
        throw new Error('Set MAXFRAME_LIVE_URL to a short YouTube video');
      const results = process.env.MAXFRAME_DESKTOP_RESULTS;
      if (!results)
        throw new Error('Set a fresh MAXFRAME_DESKTOP_RESULTS folder');
      const output = await mkdtemp(resolve('../..', results, mode + '-'));
      await resetApp(output);
      await $('#output-format').selectByAttribute('value', mode);
      await enqueue(url);
      await start();
      await openHistory();
      await expect($('span=Complete')).toBeDisplayed({ wait: 120_000 });
      const files = (await readdir(output)).filter((file) =>
        file.endsWith('.' + mode),
      );
      expect(files).toHaveLength(1);
      await verifyMedia(join(output, files[0]));
    });
  }
});
