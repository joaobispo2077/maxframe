import type { YtdlpUpdateView } from '@src/domain/ytdlp/ytdlpUpdateView.js';

type TitleBarInset = {
  height: number;
  padLeft: number;
  padRight: number;
};

type InitialAppState = {
  appName: string;
  status: 'ready';
  isPortable: boolean;
  titleBarInset: TitleBarInset;
};

type QualityOption = {
  downloadBytes?: number;
  estimatedSize?: boolean;
  formatId: string;
  container: string;
  resolutionLabel: string;
  width: number;
  height: number;
  fps: number;
  hasVideo: boolean;
  hasAudio: boolean;
  videoBitrateKbps?: number;
  audioBitrateKbps?: number;
};

type AnalyzeVideoUrlResult = {
  url: string;
  videoId: string | undefined;
  title: string;
  uploader: string;
  qualities: QualityOption[];
  bestQuality?: QualityOption;
  audioQualities: QualityOption[];
  bestAudioQuality?: QualityOption;
};

type DownloadVideoRequest = {
  url: string;
  formatId: string;
  hasAudio: boolean;
  suggestedFileName: string;
  outputMode: 'mp3' | 'mp4';
  outputDir?: string;
};

type PickOutputFolderResult =
  | { canceled: true }
  | { canceled: false; folderPath: string };

type DownloadVideoResult = {
  outputPath: string;
};

export type DiagnosticsReport = {
  ytdlpPath: string;
  ytdlpFound: boolean;
  ffmpegPath: string;
  ffmpegFound: boolean;
  platform: string;
  arch: string;
  appVersion: string;
  pathEnv: string;
  lastError: string | undefined;
  lastErrorDetail: string | undefined;
  lastSubmittedUrl: string | undefined;
  ytdlpVersion: string | undefined;
};

type MaxframeApi = {
  getInitialAppState: () => Promise<InitialAppState>;
  ping: (payload: string) => Promise<string>;
  analyzeVideoUrl: (url: string) => Promise<AnalyzeVideoUrlResult>;
  downloadVideo: (
    request: DownloadVideoRequest,
  ) => Promise<DownloadVideoResult>;
  subscribeDownloadProgress: (
    listener: (payload: { line: string }) => void,
  ) => () => void;
  cancelDownload: () => Promise<{ canceled: boolean }>;
  pickOutputFolder: () => Promise<PickOutputFolderResult>;
  setDebugMode: (on: boolean) => Promise<void>;
  getDiagnostics: () => Promise<DiagnosticsReport>;
  getLogPath: () => Promise<string>;
  showItemInFolder: (filePath: string) => Promise<void>;
  youtubeCookies?: (
    action: 'status' | 'choose' | 'clear' | 'vivaldi' | 'firefox',
  ) => Promise<'anonymous' | 'file' | 'vivaldi' | 'firefox'>;
  windowControls?: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<void>;
    close: () => Promise<void>;
    startDragging: () => Promise<void>;
  };
  getYtdlpUpdateStatus?: () => Promise<YtdlpUpdateView>;
  subscribeYtdlpUpdate?: (
    listener: (view: YtdlpUpdateView) => void,
  ) => () => void;
  startYtdlpUpdate?: () => Promise<YtdlpUpdateView>;
  dismissYtdlpUpdate?: () => Promise<YtdlpUpdateView>;
  checkYtdlpUpdate?: () => Promise<YtdlpUpdateView>;
};

declare global {
  interface Window {
    maxframeApi: MaxframeApi;
  }
}

export {};
