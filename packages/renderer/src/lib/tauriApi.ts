import type { YtdlpUpdateView } from '@src/domain/ytdlp/ytdlpUpdateView.js';

import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

import { getDebugModePreference } from './appPreferences.js';

type DownloadProgress = { line: string };
type ProgressListener = (payload: DownloadProgress) => void;

function commandError(error: unknown): unknown {
  return typeof error === 'string' ? new Error(error) : error;
}

async function invokeCommand<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw commandError(error);
  }
}

export function createTauriApi(): Window['maxframeApi'] {
  const progressListeners = new Set<ProgressListener>();
  let progressSubscription: Promise<UnlistenFn> | undefined;

  let launchCheck: Promise<YtdlpUpdateView> | undefined;
  const update = (action: 'status' | 'check' | 'install' | 'dismiss') =>
    invokeCommand<YtdlpUpdateView>('ytdlp_update', { action });
  return {
    getYtdlpUpdateStatus: () => update('status'),
    subscribeYtdlpUpdate(listener) {
      let active = true;
      launchCheck ??= update('check');
      void launchCheck
        .then((view) => {
          if (active) listener(view);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    },
    startYtdlpUpdate: () => update('install'),
    dismissYtdlpUpdate: () => update('dismiss'),
    checkYtdlpUpdate: () => update('check'),
    getInitialAppState: () => invokeCommand('get_initial_state'),
    ping: (payload) => invokeCommand('ping', { payload }),
    analyzeVideoUrl: (url) => invokeCommand('analyze_video_url', { url }),
    async downloadVideo(request) {
      // Register once for the webview and wait before a download can emit.
      progressSubscription ??= listen<DownloadProgress>(
        'download-progress',
        ({ payload }) => {
          for (const listener of progressListeners) {
            listener(payload);
          }
        },
      ).catch((error: unknown) => {
        progressSubscription = undefined;
        throw commandError(error);
      });
      await progressSubscription;
      return invokeCommand('download_video', { request });
    },
    subscribeDownloadProgress(listener) {
      const subscription: ProgressListener = (payload) => listener(payload);
      progressListeners.add(subscription);
      return () => {
        progressListeners.delete(subscription);
      };
    },
    cancelDownload: () => invokeCommand('cancel_download'),
    pickOutputFolder: () => invokeCommand('pick_output_folder'),
    youtubeCookies: (action) =>
      invokeCommand<'anonymous' | 'file' | 'vivaldi' | 'firefox'>(
        'youtube_cookies',
        {
          action,
        },
      ),
    setDebugMode: (enabled) => invokeCommand('set_debug_mode', { enabled }),
    getDiagnostics: () => invokeCommand('get_diagnostics'),
    getLogPath: () => invokeCommand('get_log_path'),
    showItemInFolder: (filePath) =>
      invokeCommand('show_item_in_folder', { filePath }),
    windowControls: {
      minimize: () => invokeCommand('minimize_window'),
      toggleMaximize: () => invokeCommand('maximize_window'),
      close: () => invokeCommand('close_window'),
      startDragging: () => invokeCommand('start_dragging'),
    },
  };
}

export function installTauriApi(): void {
  if (isTauri() && !window.maxframeApi) {
    const api = createTauriApi();
    window.maxframeApi = api;
    if (getDebugModePreference()) {
      void api.setDebugMode(true).catch(() => {});
    }
  }
}
