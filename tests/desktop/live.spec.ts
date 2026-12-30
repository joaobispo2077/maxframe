import { mkdtemp, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { $, browser, expect } from '@wdio/globals';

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
      const browserName =
        process.env.MAXFRAME_EXPECT_FIREFOX === '1'
          ? 'Firefox'
          : process.env.MAXFRAME_EXPECT_VIVALDI === '1'
            ? 'Vivaldi'
            : undefined;
      if (browserName) {
        await $('button=Settings').click();
        await expect($('body')).toHaveText(
          expect.stringContaining(`Using ${browserName} for YouTube`),
        );
        await $('button=Analyze').click();
      }
      await $('#output-format').selectByAttribute('value', mode);
      await enqueue(url);
      await start();
      await openHistory(120_000);
      await browser.waitUntil(
        async () =>
          (await $('span=Complete').isDisplayed()) ||
          (await $('span=Analyze failed').isDisplayed()) ||
          (await $('span=Download failed').isDisplayed()),
        { timeout: 120_000 },
      );
      if (!(await $('span=Complete').isDisplayed())) {
        const step = (await $('span=Analyze failed').isDisplayed())
          ? 'Analysis'
          : 'Download';
        const verification = (await $('body').getText()).includes(
          'YouTube requested sign-in verification',
        );
        throw new Error(
          verification ? `${step} requires YouTube sign-in` : `${step} failed`,
        );
      }
      const files = (await readdir(output)).filter((file) =>
        file.endsWith('.' + mode),
      );
      expect(files).toHaveLength(1);
      await verifyMedia(join(output, files[0]));
    });
  }
});
