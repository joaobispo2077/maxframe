/**
 * YouTube returns this when the yt-dlp extractor is too old to impersonate
 * a current client. Distinct from yt-dlp's generic "update with yt-dlp -U"
 * footer, which is appended to unrelated failures (including SSL).
 */
const OUTDATED_EXTRACTOR_MARKER = 'not available on this app';

export const YTDLP_OUTDATED_USER_MESSAGE =
  'YouTube refused this video because yt-dlp is out of date. Update yt-dlp to the latest version (or set YT_DLP_PATH to a current binary) and try again.';

export function isOutdatedYtdlpExtractorError(detail: string): boolean {
  return detail.toLowerCase().includes(OUTDATED_EXTRACTOR_MARKER);
}

export function userFacingMessageForYtdlpError(
  detail: string,
  fallback: string,
): string {
  if (isOutdatedYtdlpExtractorError(detail)) {
    return YTDLP_OUTDATED_USER_MESSAGE;
  }
  return fallback;
}
