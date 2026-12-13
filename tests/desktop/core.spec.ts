import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { $, expect } from '@wdio/globals';

import {
  analyze,
  cancelAndRecover,
  downloadAndVerify,
  input,
  qualityResults,
  quick,
  resetApp,
  tab,
  verifyMedia,
} from './app.js';
import { respondToDialog } from './windows-dialog.js';

describe('Core Windows desktop cases', () => {
  beforeEach(async () => resetApp());

  it('UI-01 opens a usable app and navigates the three main views', async () => {
    await expect(input()).toBeDisplayed();
    await tab('Queue');
    await expect($('h2=Download queue')).toBeDisplayed();
    await tab('Settings');
    await expect($('#default-output-format')).toBeDisplayed();
    await tab('Analyze');
    await expect(input()).toBeDisplayed();
  });

  it('UI-02 analyzes a controlled media URL using the Rust bridge', async () => {
    await analyze(quick);
    await expect(qualityResults()).toBeDisplayed();
    await expect($('body')).toHaveText(
      expect.stringContaining('Best raw quality:'),
    );
  });

  it('UI-05 shows real download progress and saves decodable media', async () => {
    await downloadAndVerify();
    if (process.env.MAXFRAME_DESKTOP_SUITE === 'full') {
      const directory = process.env.MAXFRAME_TEST_OUTPUT;
      if (!directory) throw new Error('Missing desktop fixture path');
      const before = new Set(await readdir(directory));
      await tab('Analyze');
      await analyze(quick);
      await $('button[aria-label^="Download best MP4"]').click();
      await respondToDialog('Save download', 'accept');
      await expect(
        $('button[aria-label="Open containing folder"]'),
      ).toBeDisplayed();
      const downloaded = (await readdir(directory)).find(
        (file) => file.endsWith('.mp4') && !before.has(file),
      );
      if (!downloaded)
        throw new Error('Save did not create a video in the selected folder');
      await verifyMedia(join(directory, downloaded));
      await $('button[aria-label="Dismiss save message"]').click();
    }
  });

  it('UI-06 cancels an active transfer and can complete a later one', async () => {
    await cancelAndRecover();
  });
});
