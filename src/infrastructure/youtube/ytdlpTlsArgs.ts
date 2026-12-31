/**
 * yt-dlp embeds Python's certifi CA bundle, which does not include antivirus
 * or corporate TLS-inspection issuers that Windows (and the browser) already
 * trust. That surfaces as CERTIFICATE_VERIFY_FAILED / unable to get local
 * issuer certificate when analyzing or downloading YouTube URLs.
 */
export const YTDLP_TLS_ARGS = ['--no-check-certificate'] as const;

export function withYtdlpTlsArgs(args: readonly string[]): string[] {
  return [...YTDLP_TLS_ARGS, ...args];
}
