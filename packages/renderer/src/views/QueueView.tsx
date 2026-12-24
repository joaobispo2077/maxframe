import type { useDownloadQueue } from '../hooks/useDownloadQueue.js';

import { Button, Text, VStack } from '@chakra-ui/react';
import { failedQueueUrls } from '@src/domain/download-queue/model.js';

import { DownloadQueuePanel } from '../components/DownloadQueuePanel.js';

type QueueState = ReturnType<typeof useDownloadQueue>;

type RunnerState = {
  error?: string | undefined;
  running: boolean;
  canStart: boolean;
  start: () => Promise<void>;
  stop: () => Promise<void>;
};

type QueueViewProps = {
  queue: Pick<
    QueueState,
    | 'model'
    | 'summary'
    | 'moveJobInQueue'
    | 'removeJobFromQueue'
    | 'enqueueBulkText'
  >;
  runner: RunnerState;
};

export function QueueView({ queue, runner }: QueueViewProps) {
  const hasJobs = queue.model.jobs.length > 0;
  const failed = failedQueueUrls(queue.model);

  return (
    <VStack gap={4} align="stretch">
      {runner.error && hasJobs && <Text role="alert">{runner.error}</Text>}
      {!runner.running && failed.length > 0 ? (
        <Button
          alignSelf="start"
          onClick={() => queue.enqueueBulkText(failed.join('\n'))}
        >
          Add failed links back to queue ({failed.length})
        </Button>
      ) : !hasJobs ? (
        <Text fontSize="sm" color="fg.muted">
          No URLs in the queue yet. Paste links on the Analyze tab and choose
          Add to queue.
        </Text>
      ) : null}
      <DownloadQueuePanel
        model={queue.model}
        summary={queue.summary}
        moveJobInQueue={queue.moveJobInQueue}
        removeJobFromQueue={queue.removeJobFromQueue}
        runnerRunning={runner.running}
        runnerCanStart={runner.canStart}
        onRunnerStart={() => void runner.start()}
        onRunnerStop={() => void runner.stop()}
      />
    </VStack>
  );
}
