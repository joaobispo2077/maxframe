import { useEffect, useState } from 'react';

import { AppNav } from './components/AppNav.js';
import { AppShell } from './components/AppShell.js';
import { YtdlpUpdateBanner } from './components/YtdlpUpdateBanner.js';
import { useActiveDownload } from './hooks/useActiveDownload.js';
import { useAnalyzeFlow } from './hooks/useAnalyzeFlow.js';
import { useAppNavigation } from './hooks/useAppNavigation.js';
import { useDownloadQueue } from './hooks/useDownloadQueue.js';
import { useQueueRunner } from './hooks/useQueueRunner.js';
import { useYtdlpUpdate } from './hooks/useYtdlpUpdate.js';
import {
  getDebugModePreference,
  setDefaultOutputMode,
} from './lib/appPreferences.js';
import { PAGE_SUBTITLES } from './lib/pageSubtitles.js';
import { YOUTUBE_BLOCKED_MESSAGE } from './lib/userFacingErrors.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { AnalyzeView } from './views/AnalyzeView.js';
import { QueueView } from './views/QueueView.js';

function ytdlpWorkInProgress(input: {
  analyzing: boolean;
  downloading: boolean;
  queueRunning: boolean;
}): boolean {
  return input.analyzing || input.downloading || input.queueRunning;
}

function App() {
  const { activeTab, setActiveTab } = useAppNavigation('analyze');
  const [isPortable, setIsPortable] = useState(false);
  const [titleBarInset, setTitleBarInset] = useState({
    height: 0,
    padLeft: 0,
    padRight: 0,
  });
  const [debugMode, setDebugMode] = useState(getDebugModePreference);
  const [downloadFailed, setDownloadFailed] = useState(false);

  const queue = useDownloadQueue();
  const analyze = useAnalyzeFlow({
    enqueueBulkText: queue.enqueueBulkText,
    debugMode,
  });

  const download = useActiveDownload({
    result: analyze.result,
    outputMode: analyze.outputMode,
    setError: (message) => {
      setDownloadFailed(message !== undefined);
      analyze.setError(message);
    },
    setDiagnosticsReport: analyze.setDiagnosticsReport,
    setReportCopied: analyze.setReportCopied,
  });

  const runner = useQueueRunner({
    model: queue.model,
    dispatch: queue.dispatch,
    outputMode: analyze.outputMode,
    downloadBusy: download.downloadBusy,
  });
  const ytdlp = useYtdlpUpdate();
  const ytdlpBlocked = ytdlpWorkInProgress({
    analyzing: analyze.loading,
    downloading: download.downloadBusy,
    queueRunning: runner.running,
  });

  useEffect(() => {
    window.maxframeApi
      ?.getInitialAppState?.()
      .then((s) => {
        setIsPortable(s.isPortable ?? false);
        setTitleBarInset(
          s.titleBarInset ?? { height: 0, padLeft: 0, padRight: 0 },
        );
      })
      .catch(() => {});
  }, []);

  async function handleAnalyze(): Promise<void> {
    setDownloadFailed(false);
    download.clearSaveMessage();
    download.setHoveredFormatId(null);
    await analyze.analyzeUrl();
  }

  return (
    <AppShell
      isPortable={isPortable}
      titleBarInset={titleBarInset}
      subtitle={PAGE_SUBTITLES[activeTab]}
      onGoHome={() => setActiveTab('analyze')}
      headerActions={<AppNav activeTab={activeTab} onChange={setActiveTab} />}
    >
      <YtdlpUpdateBanner
        view={ytdlp.view}
        blocked={ytdlpBlocked}
        onUpdate={() => void ytdlp.update()}
        onDismiss={() => void ytdlp.dismiss()}
        onCheck={() => void ytdlp.checkNow()}
      />
      {activeTab === 'analyze' ? (
        <AnalyzeView
          analyze={analyze}
          download={download}
          queueRunnerActive={runner.running}
          onAnalyze={handleAnalyze}
          onRetryDownload={downloadFailed ? download.retryDownload : undefined}
          showYtdlpUpdate={analyze.error === YOUTUBE_BLOCKED_MESSAGE}
          ytdlpUpdateBlocked={ytdlpBlocked}
          onUpdateYtdlp={() => void ytdlp.update()}
        />
      ) : null}
      {activeTab === 'queue' ? (
        <QueueView
          queue={queue}
          runner={{
            error: runner.error,
            running: runner.running,
            canStart:
              queue.model.jobs.length > 0 &&
              !runner.running &&
              !download.downloadBusy,
            start: runner.start,
            stop: runner.stop,
          }}
        />
      ) : null}
      {activeTab === 'settings' ? (
        <SettingsPage
          embedded
          onDebugModeChange={setDebugMode}
          defaultOutputMode={analyze.outputMode}
          onDefaultOutputModeChange={(mode) => {
            setDefaultOutputMode(mode);
            analyze.setOutputMode(mode);
          }}
          ytdlpVersion={ytdlp.view?.version}
          ytdlpSource={ytdlp.view?.source}
          showYtdlpDisclosure={ytdlp.view?.showLaunchDisclosure}
          showYtdlpCheckNow={ytdlp.view?.manualCheckEnabled}
          onCheckYtdlpNow={() => void ytdlp.checkNow()}
        />
      ) : null}
    </AppShell>
  );
}

export default App;
