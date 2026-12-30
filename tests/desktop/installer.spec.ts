import { $, expect } from '@wdio/globals';

describe('Release installer', () => {
  it('WIN-01 opens a usable desktop window from the installed artifact', async () => {
    await expect($('#unified-queue-urls')).toBeDisplayed({ wait: 20_000 });
    await $('button=Settings').click();
    await expect($('#default-output-format')).toBeDisplayed();
  });
});
