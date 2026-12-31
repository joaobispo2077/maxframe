import type { AnalyzeVideoResult } from '../lib/analyzeVideoResultType.js';

import { Button, Text, VStack } from '@chakra-ui/react';

import { downloadSize } from '../lib/downloadSize.js';
import { resolveBestDownload } from '../lib/resolveBestDownload.js';

type DownloadBestButtonProps = {
  result: AnalyzeVideoResult;
  outputMode: 'mp3' | 'mp4';
  downloadBusy: boolean;
  loading: boolean;
  onDownload: (formatId: string, hasAudio: boolean) => void;
};

export function DownloadBestButton({
  result,
  outputMode,
  downloadBusy,
  loading,
  onDownload,
}: DownloadBestButtonProps) {
  const target = resolveBestDownload(result, outputMode);
  if (!target) {
    return null;
  }

  const audio = outputMode === 'mp3';
  const size = downloadSize(
    audio ? result.bestAudioQuality : result.bestQuality,
  );
  return (
    <VStack align="stretch" gap={2}>
      <Text textAlign="center" fontWeight="semibold" aria-live="polite">
        {audio ? 'Source download' : 'Download size'} · {size}
        {audio && ' · MP3 size varies after conversion'}
      </Text>
      <Button
        data-testid="download-button"
        type="button"
        colorPalette="purple"
        variant="solid"
        size="md"
        cursor="pointer"
        transition="colors 0.2s ease"
        onClick={() => void onDownload(target.formatId, target.hasAudio)}
        disabled={downloadBusy || loading}
        aria-label={`Download best ${outputMode.toUpperCase()} (${target.label})`}
      >
        Download best {outputMode.toUpperCase()} ({target.label})
      </Button>
    </VStack>
  );
}
