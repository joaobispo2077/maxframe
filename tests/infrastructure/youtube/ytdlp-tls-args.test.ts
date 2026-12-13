import {
  YTDLP_TLS_ARGS,
  withYtdlpTlsArgs,
} from '@src/infrastructure/youtube/ytdlpTlsArgs';
import { describe, expect, it } from 'vitest';

describe('ytdlpTlsArgs', () => {
  it('disables certificate verification so antivirus TLS inspection cannot block YouTube', () => {
    expect(YTDLP_TLS_ARGS).toEqual(['--no-check-certificate']);
  });

  it('prepends TLS args before the rest of the yt-dlp command', () => {
    expect(
      withYtdlpTlsArgs(['-J', '--skip-download', 'https://youtu.be/x']),
    ).toEqual([
      '--no-check-certificate',
      '-J',
      '--skip-download',
      'https://youtu.be/x',
    ]);
  });
});
