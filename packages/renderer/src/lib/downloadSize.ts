import type { AnalyzeVideoResult } from './analyzeVideoResultType.js';

export function downloadSize(quality?: AnalyzeVideoResult['bestQuality']) {
  const bytes = quality?.downloadBytes;
  if (!bytes || !Number.isFinite(bytes) || bytes < 0) return 'Size unavailable';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = 0;
  while (value >= 1000 && index < units.length - 1) {
    value /= 1000;
    index++;
  }
  const amount = value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return `${quality?.estimatedSize ? '≈ ' : ''}${amount} ${units[index]}`;
}
