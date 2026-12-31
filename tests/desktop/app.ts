import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { browser, $, expect } from '@wdio/globals';

import { ffmpeg } from './fixtures.mjs';

const run = promisify(execFile);
const baseUrl = 'https://www.youtube.com/watch?v=Maxframe00';
export const quick = `${baseUrl}1`;
export const slow = `${baseUrl}2`;
export const unavailable = `${baseUrl}3`;

export const input = () => $('#unified-queue-urls');
export const queueRows = () =>
  browser.$$('[data-testid^="queue-job-"]').getElements();
export const stop = () => $('button[aria-label="Stop queue"]');
export const qualityResults = () => $('[aria-label="quality-results"]');

export async function tab(name: string) {
  await $(`//*[@role="tab" and normalize-space(.)="${name}"]`).click();
}

function folder() {
  const path = process.env.MAXFRAME_TEST_OUTPUT;
  if (!path)
    throw new Error('The desktop fixture did not provide an output directory');
  return path;
}

export async function resetApp(saveFolder: string | null = folder()) {
  await $('[aria-label="Main navigation"]').waitForDisplayed();
  await browser.execute((output) => {
    localStorage.clear();
    if (output) localStorage.setItem('maxframe.lastOutputFolder', output);
  }, saveFolder);
  await browser.refresh();
  await input().waitForDisplayed();
}

export async function analyze(url: string) {
  await input().setValue(url);
  await $('[data-testid="check-quality-button"]').click();
}

export async function enqueue(...urls: string[]) {
  await tab('Analyze');
  await input().setValue(urls.join('\n'));
  await $('[data-testid="add-to-queue"]').click();
  await tab('Queue');
  await $('button[aria-label="Start queue"]').waitForEnabled();
}

export async function openHistory(timeout = 15_000) {
  const history = await $('button*=History (');
  await history.waitForDisplayed({ timeout });
  if ((await history.getAttribute('aria-expanded')) !== 'true')
    await history.click();
}

export async function start() {
  await $('button[aria-label="Start queue"]').click();
}

async function savedFiles(output: string, extension = '.mp4') {
  return (await readdir(output)).filter((file) => file.endsWith(extension));
}

export async function downloadAndVerify(
  url = slow,
  output = folder(),
  extension = '.mp4',
) {
  const before = new Set(await savedFiles(output, extension));
  await enqueue(url);
  await start();
  if (url === slow) {
    const progress = $('[data-testid^="queue-job-"] [role="progressbar"]');
    await browser.waitUntil(
      async () => {
        if (!(await progress.isDisplayed())) return false;
        const value = Number(await progress.getAttribute('aria-valuenow'));
        return value > 0 && value < 100;
      },
      {
        timeout: 20_000,
        timeoutMsg: 'The desktop never displayed partial download progress',
      },
    );
  }
  await openHistory();
  await expect($('span=Complete')).toBeDisplayed({ wait: 20_000 });
  await browser.waitUntil(
    async () =>
      (await savedFiles(output, extension)).some((file) => !before.has(file)),
    {
      timeout: 10_000,
      timeoutMsg: 'The desktop did not save a new media file',
    },
  );
  const saved = (await savedFiles(output, extension)).find(
    (file) => !before.has(file),
  );
  if (!saved) throw new Error('The completed download was not present on disk');
  await verifyMedia(join(output, saved));
}

export async function verifyMedia(path: string) {
  const content = await readFile(path);
  expect(content.byteLength).toBeGreaterThan(1000);
  const streams = path.endsWith('.mp3')
    ? ['-map', '0:a:0']
    : ['-map', '0:v:0', '-map', '0:a:0'];
  await run(
    ffmpeg,
    ['-v', 'error', '-xerror', '-i', path, ...streams, '-f', 'null', '-'],
    {
      windowsHide: true,
      timeout: 20_000,
    },
  );
}

export async function cancelAndRecover() {
  await enqueue(slow);
  await start();
  await expect(stop()).toBeDisplayed();
  await browser.waitUntil(
    async () => (await $('body').getText()).includes('Downloading'),
    { timeout: 12_000 },
  );
  await stop().click();
  await openHistory();
  await expect($('span=Canceled')).toBeDisplayed();
  const output = await mkdtemp(join(folder(), 'recovery-'));
  await resetApp(output);
  await downloadAndVerify(quick, output);
}
