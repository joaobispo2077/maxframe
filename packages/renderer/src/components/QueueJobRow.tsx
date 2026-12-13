import type { QueueJob } from '@src/domain/download-queue/model.js';

import { Box, Button, HStack, Progress, Text, VStack } from '@chakra-ui/react';

import { QueuePhaseBadge } from './QueuePhaseBadge.js';

export type QueueJobRowProps = {
  job: QueueJob;
  isActive: boolean;
  disableMoveUp: boolean;
  disableMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
};

function primaryTitle(job: QueueJob): string {
  return job.analysis?.title ?? job.submittedUrl;
}

function QueueJobProgress({
  progress,
  isActive,
}: {
  progress: QueueJob['progress'];
  isActive: boolean;
}) {
  const { stage, percent, speedLabel, etaLabel, sizeLabel } = progress;
  const statsLine = [
    speedLabel,
    etaLabel && etaLabel !== 'done' && `ETA ${etaLabel}`,
    sizeLabel,
  ]
    .filter(Boolean)
    .join(' · ');
  const indeterminate =
    stage === 'waiting' || (stage === 'merging' && percent <= 0);

  return (
    <VStack gap={1} align="stretch">
      <Progress.Root
        value={indeterminate ? undefined : percent}
        max={100}
        size="sm"
        colorPalette={isActive ? 'cyan' : 'gray'}
      >
        <Progress.Track borderRadius="full">
          <Progress.Range style={{ transition: 'width 0.3s ease' }} />
        </Progress.Track>
      </Progress.Root>
      <HStack justify="space-between" gap={2}>
        <Text fontSize="xs" color="fg.muted" aria-live="polite">
          {statsLine || '\u00a0'}
        </Text>
        <Text textStyle="queueNumeric" fontWeight="medium" color="fg">
          {stage === 'waiting' ? '0%' : `${percent.toFixed(0)}%`}
        </Text>
      </HStack>
    </VStack>
  );
}

export function QueueJobRow({
  job,
  isActive,
  disableMoveUp,
  disableMoveDown,
  onMoveUp,
  onMoveDown,
  onRemove,
}: QueueJobRowProps) {
  const title = primaryTitle(job);
  const showProgress =
    job.phase === 'download' ||
    job.phase === 'post' ||
    job.progress.stage !== 'waiting';

  return (
    <Box
      data-testid={`queue-job-${job.id}`}
      p={3}
      borderRadius="md"
      bg={isActive ? 'queue.rowActive' : 'queue.panel'}
      borderWidth="1px"
      borderColor="border"
      borderLeftWidth={isActive ? '3px' : '1px'}
      borderLeftColor={isActive ? 'queue.rail' : 'border'}
    >
      <VStack gap={2} align="stretch">
        <HStack justify="space-between" gap={3} align="flex-start">
          <VStack gap={1} align="stretch" flex={1} minW={0}>
            <Text textStyle="queueTitle" lineClamp={2} title={title}>
              {title}
            </Text>
            <Text textStyle="queueMeta" lineClamp={1} title={job.submittedUrl}>
              {job.submittedUrl}
            </Text>
          </VStack>
          <QueuePhaseBadge job={job} />
        </HStack>

        {showProgress ? (
          <QueueJobProgress progress={job.progress} isActive={isActive} />
        ) : null}

        <HStack gap={2} justify="flex-end" flexWrap="wrap">
          <Button
            type="button"
            size="xs"
            variant="outline"
            aria-label="Move up in queue"
            disabled={disableMoveUp}
            onClick={onMoveUp}
          >
            Up
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            aria-label="Move down in queue"
            disabled={disableMoveDown}
            onClick={onMoveDown}
          >
            Down
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            colorPalette="red"
            aria-label="Remove from queue"
            data-testid={`queue-remove-${job.id}`}
            onClick={onRemove}
          >
            Remove
          </Button>
        </HStack>
      </VStack>
    </Box>
  );
}
