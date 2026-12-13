import {
  YTDLP_OUTDATED_USER_MESSAGE,
  isOutdatedYtdlpExtractorError,
  userFacingMessageForYtdlpError,
} from '@src/domain/ytdlp/YtdlpOutdatedPolicy';
import { describe, expect, it } from 'vitest';

describe('YtdlpOutdatedPolicy', () => {
  it('detects YouTube refusing an outdated player client', () => {
    const detail =
      'ERROR: [youtube] QAFWqyAKYEo: The following content is not available on this app.. Watch on the latest version of YouTube.';
    expect(isOutdatedYtdlpExtractorError(detail)).toBe(true);
  });

  it('does not treat SSL failures as an outdated extractor', () => {
    const detail =
      'ERROR: [youtube] QAFWqyAKYEo: Unable to download API page: [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: unable to get local issuer certificate (_ssl.c:1007); please report this issue on  https://github.com/yt-dlp/yt-dlp/issues?q= . Confirm you are on the latest version using  yt-dlp -U';
    expect(isOutdatedYtdlpExtractorError(detail)).toBe(false);
  });

  it('returns the upgrade prompt when the extractor is stale', () => {
    const fallback =
      'Could not analyze this video right now. Please try again.';
    expect(
      userFacingMessageForYtdlpError(
        'The following content is not available on this app.',
        fallback,
      ),
    ).toBe(YTDLP_OUTDATED_USER_MESSAGE);
  });

  it('keeps the fallback message for unrelated yt-dlp errors', () => {
    const fallback =
      'Could not analyze this video right now. Please try again.';
    expect(userFacingMessageForYtdlpError('network down', fallback)).toBe(
      fallback,
    );
  });
});
