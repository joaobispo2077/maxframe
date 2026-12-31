import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { browser, $, expect } from '@wdio/globals';

import {
  analyze,
  cancelAndRecover,
  downloadAndVerify,
  enqueue,
  input,
  openHistory,
  qualityResults,
  queueRows,
  quick,
  resetApp,
  slow,
  start,
  stop,
  tab,
  unavailable,
} from './app.js';
import { launchApp } from './webview.mjs';
import { respondToDialog } from './windows-dialog.js';

describe('Additional Windows release cases', () => {
  beforeEach(async () => resetApp());

  it('UI-03 rejects bad input and recovers on a valid media URL', async () => {
    await analyze('https://example.invalid/wrong');
    await expect($('[role="alert"]')).toBeDisplayed();
    await analyze(quick);
    await expect(qualityResults()).toBeDisplayed();
  });

  it('UI-04 selects a usable video or audio format', async () => {
    await analyze(quick);
    await expect($('button[aria-label^="Download best MP4"]')).toBeEnabled();
    await $('#output-format').selectByAttribute('value', 'mp3');
    await expect($('button[aria-label^="Download best MP3"]')).toBeEnabled();
  });

  it('UI-07 queues multiple jobs, reorders them and can remove them', async () => {
    await enqueue(quick, slow);
    const original = await queueRows();
    await expect(original[0]).toHaveText(
      expect.stringContaining('Maxframe001'),
    );
    await original[1].$('button[aria-label="Move up in queue"]').click();
    const reordered = await queueRows();
    await expect(reordered[0]).toHaveText(
      expect.stringContaining('Maxframe002'),
    );
    await reordered[0].$('button[aria-label="Remove from queue"]').click();
    await browser.waitUntil(async () => (await queueRows()).length === 1);
    await (await queueRows())[0]
      .$('button[aria-label="Remove from queue"]')
      .click();
    await browser.waitUntil(async () => (await queueRows()).length === 0);
  });

  it('UI-08 records completed, failed and cancelled jobs in history', async () => {
    await enqueue(unavailable, quick, slow);
    await start();
    await openHistory();
    await expect($('span=Analyze failed')).toBeDisplayed({ wait: 25_000 });
    await expect($('span=Complete')).toBeDisplayed({ wait: 25_000 });
    await browser.waitUntil(
      async () => (await $('body').getText()).includes('Downloading'),
      { timeout: 15_000 },
    );
    await stop().click();
    await expect($('span=Canceled')).toBeDisplayed();
  });

  it('UI-09 restores output preferences when reopening the app', async () => {
    await tab('Settings');
    await $('#default-output-format').selectByAttribute('value', 'mp3');
    await expect($('#default-output-format')).toHaveValue('mp3');
    expect(
      await browser.execute(() =>
        localStorage.getItem('maxframe.defaultOutputMode'),
      ),
    ).toBe('mp3');

    // Let the app close its own window before the driver ends the session.
    await browser.execute(() => {
      const close = document.querySelector<HTMLButtonElement>(
        'button[aria-label="Close window"]',
      );
      if (!close) throw new Error('The desktop close button is missing');
      window.setTimeout(() => close.click(), 0);
    });
    await browser.waitUntil(async () => {
      try {
        return (await browser.getWindowHandles()).length === 0;
      } catch (error) {
        if (
          error instanceof Error &&
          /invalid session id|no such window|disconnected/iu.test(error.message)
        ) {
          return true;
        }
        throw error;
      }
    });
    await launchApp();
    await browser.reloadSession();
    await input().waitForDisplayed({ timeout: 30_000 });
    await expect($('#output-format')).toHaveValue('mp3');
    await tab('Settings');
    await expect($('body')).toHaveText(
      expect.stringContaining(
        process.env.MAXFRAME_TEST_OUTPUT ?? 'missing fixture path',
      ),
    );
    await downloadAndVerify(quick, process.env.MAXFRAME_TEST_OUTPUT, '.mp3');
  });

  it('UI-10 exposes diagnostics on demand and returns to the normal error view', async () => {
    await tab('Settings');
    await $('button=Off').click();
    await expect($('body')).toHaveText(expect.stringContaining('Log file:'));
    await tab('Analyze');
    await analyze(unavailable);
    await expect($('[role="alert"]')).toBeDisplayed({ wait: 20_000 });
    await expect($('button=Copy report')).toBeDisplayed({ wait: 20_000 });
    await tab('Settings');
    await $('button=On').click();
    await tab('Analyze');
    await analyze('https://example.invalid/diagnostics-off');
    await expect($('[role="alert"]')).toHaveText(
      expect.stringContaining("Couldn't load this video's details"),
    );
    await expect($('button=Copy report')).not.toBeDisplayed();
  });

  it('UI-11 exposes keyboard focus and runs Analyze using the keyboard', async () => {
    await input().setValue(quick);
    await browser.keys('Tab');
    await expect($('#output-format')).toBeFocused();
    await browser.keys('Tab');
    await expect($('[data-testid="check-quality-button"]')).toBeFocused();
    await browser.keys('Enter');
    await expect(qualityResults()).toBeDisplayed();
  });

  it('WIN-02 cancels the native folder picker and then uses the chosen directory', async () => {
    const output = process.env.MAXFRAME_TEST_DIALOG_FOLDER;
    if (!output) throw new Error('Missing dialog test output path');
    await resetApp(null);
    await enqueue(quick);
    await start();
    await respondToDialog('Select output folder', 'cancel');
    await expect($('button[aria-label="Start queue"]')).toBeEnabled();
    await start();
    await respondToDialog('Select output folder', 'accept');
    await openHistory();
    await expect($('span=Complete')).toBeDisplayed();
    await tab('Settings');
    await expect($('body')).toHaveText(expect.stringContaining(output));
  });

  it('WIN-03 runs the real media processes and can recover after cancellation', async () => {
    const output = join(
      process.env.MAXFRAME_TEST_OUTPUT ?? '',
      'native-bridge',
    );
    await mkdir(output, { recursive: true });
    await resetApp(output);
    await downloadAndVerify(quick, output);
    await cancelAndRecover();
  });

  it('WIN-04 reports a real yt-dlp failure and keeps the app usable', async () => {
    await analyze(unavailable);
    await expect($('[role="alert"]')).toBeDisplayed();
    await analyze(quick);
    await expect(qualityResults()).toBeDisplayed();
    await tab('Settings');
    await expect($('#default-output-format')).toBeDisplayed();
  });
});
