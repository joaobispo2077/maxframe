import { AnalyzeVideoUrlError } from '@src/application/errors/AnalyzeVideoErrors';
import { createAnalyzeVideoUrlUseCase } from '@src/application/use-cases/AnalyzeVideoUrlUseCase';
import { YTDLP_OUTDATED_USER_MESSAGE } from '@src/domain/ytdlp/YtdlpOutdatedPolicy';
import { probeYtdlpVersion } from '@src/infrastructure/youtube/probeYtdlpVersion';
import { createYtdlpVideoMetadataGateway } from '@src/infrastructure/youtube/YtdlpVideoMetadataGateway';
import { describe, expect, it } from 'vitest';

if (process.env.MAXFRAME_YTDLP_OUTDATED_SMOKE !== '1') {
  throw new Error(
    'Refusing to hit YouTube. Set MAXFRAME_YTDLP_OUTDATED_SMOKE=1 and YT_DLP_PATH to a pinned old yt-dlp (see npm run test:smoke:ytdlp-outdated).',
  );
}

/** Chocolatey pin that reproduced the YouTube "not available on this app" refusal. */
const PINNED_VERSION = process.env.PINNED_YTDLP_VERSION ?? '2025.08.11';
/** Same watch URL that failed analyze on that pin after TLS was unblocked. */
const REPRO_URL = 'https://www.youtube.com/watch?v=QAFWqyAKYEo';

describe('yt-dlp outdated extractor smoke', () => {
  it('prompts to upgrade when analyzing with a pinned old yt-dlp', async () => {
    const executable = process.env.YT_DLP_PATH?.trim();
    expect(
      executable,
      'YT_DLP_PATH must point at the pinned old yt-dlp',
    ).toBeTruthy();

    const version = await probeYtdlpVersion(executable as string);
    expect(version).toContain(PINNED_VERSION);

    const analyzeVideoUrl = createAnalyzeVideoUrlUseCase(
      createYtdlpVideoMetadataGateway({
        ytdlpExecutable: executable,
        timeoutMs: 90_000,
      }),
    );

    let caught: unknown;
    try {
      await analyzeVideoUrl(REPRO_URL);
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AnalyzeVideoUrlError);
    const analyzeError = caught as AnalyzeVideoUrlError;
    expect(analyzeError.code).toBe('METADATA_UNAVAILABLE');
    expect(analyzeError.message).toBe(YTDLP_OUTDATED_USER_MESSAGE);
    expect(analyzeError.technicalDetail?.toLowerCase()).toContain(
      'not available on this app',
    );
  }, 120_000);
});
