import { type ReactElement } from 'react';

import { ChakraProvider } from '@chakra-ui/react';
import {
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
} from '@testing-library/react';
import App from '@ui/App';
import { maxframeSystem } from '@ui/theme/maxframeTheme';
import { beforeEach, describe, expect, it, vi } from 'vitest';

function render(ui: ReactElement) {
  return rtlRender(
    <ChakraProvider value={maxframeSystem}>{ui}</ChakraProvider>,
  );
}

const DIAGNOSTICS_REPORT = {
  ytdlpPath: 'yt-dlp',
  ytdlpFound: false,
  ffmpegPath: 'ffmpeg',
  ffmpegFound: false,
  platform: 'win32',
  arch: 'x64',
  appVersion: '1.0.1',
  pathEnv: 'C:\\Windows',
  lastError: 'yt-dlp not found',
  lastErrorDetail: 'ERROR: could not find yt-dlp',
  lastSubmittedUrl:
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ&start_radio=1',
  ytdlpVersion: undefined,
};

function setupMaxframeApi(overrides: Partial<typeof window.maxframeApi> = {}) {
  window.maxframeApi = {
    getInitialAppState: vi.fn().mockResolvedValue({
      appName: 'Maxframe',
      status: 'ready',
      isPortable: false,
      titleBarInset: { height: 0, padLeft: 0, padRight: 0 },
    }),
    ping: vi.fn(),
    analyzeVideoUrl: vi.fn(),
    downloadVideo: vi.fn(),
    subscribeDownloadProgress: vi.fn(() => () => {}),
    cancelDownload: vi.fn().mockResolvedValue({ canceled: false }),
    pickOutputFolder: vi.fn().mockResolvedValue({ canceled: true }),
    setDebugMode: vi.fn().mockResolvedValue(undefined),
    getDiagnostics: vi.fn().mockResolvedValue(DIAGNOSTICS_REPORT),
    getLogPath: vi
      .fn()
      .mockResolvedValue('C:\\AppData\\Maxframe\\maxframe-debug.log'),
    showItemInFolder: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('App debug mode', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calls getDiagnostics and renders DiagnosticBlock when error occurs and debug mode is on', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) => {
      if (key === 'maxframe.debugMode') return 'true';
      return null;
    });

    setupMaxframeApi({
      analyzeVideoUrl: vi.fn().mockRejectedValue(new Error('yt-dlp not found')),
    });

    render(<App />);

    fireEvent.change(
      screen.getByRole('textbox', { name: /^YouTube links$/i }),
      {
        target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: /check quality/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(window.maxframeApi.getDiagnostics).toHaveBeenCalled();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /copy report/i }),
      ).toBeInTheDocument();
    });
  });

  it('does NOT call getDiagnostics when debug mode is off', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => null);

    setupMaxframeApi({
      analyzeVideoUrl: vi.fn().mockRejectedValue(new Error('yt-dlp not found')),
    });

    render(<App />);

    fireEvent.change(
      screen.getByRole('textbox', { name: /^YouTube links$/i }),
      {
        target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: /check quality/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(window.maxframeApi.getDiagnostics).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: /copy report/i }),
    ).not.toBeInTheDocument();
  });

  it('shows diagnostics after debug mode is enabled from Settings', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});
    setupMaxframeApi({
      analyzeVideoUrl: vi.fn().mockRejectedValue(new Error('yt-dlp not found')),
    });

    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    expect(window.maxframeApi.setDebugMode).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('tab', { name: 'Analyze' }));
    fireEvent.change(
      screen.getByRole('textbox', { name: /^YouTube links$/i }),
      {
        target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: /check quality/i }));

    expect(
      await screen.findByRole('button', { name: /copy report/i }),
    ).toBeInTheDocument();
  });
});
