import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { createTauriApi } from '@ui/lib/tauriApi';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));

const request = {
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  formatId: '18',
  hasAudio: true,
  suggestedFileName: 'Example.mp4',
  outputMode: 'mp4',
} as const;

describe('Tauri renderer API', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('checks once across remounts and routes update actions through Rust', async () => {
    const api = createTauriApi();
    const first = vi.fn();
    const second = vi.fn();
    vi.mocked(invoke).mockResolvedValue({ phase: 'idle' });
    api.subscribeYtdlpUpdate!(first)();
    api.subscribeYtdlpUpdate!(second);
    await vi.waitFor(() =>
      expect(second).toHaveBeenCalledWith({ phase: 'idle' }),
    );
    expect(first).not.toHaveBeenCalled();
    await api.getYtdlpUpdateStatus!();
    await api.startYtdlpUpdate!();
    await api.dismissYtdlpUpdate!();
    expect(vi.mocked(invoke).mock.calls).toEqual(
      ['check', 'status', 'install', 'dismiss'].map((action) => [
        'ytdlp_update',
        { action },
      ]),
    );
  });

  it('registers progress before invoking a download and removes unsubscribed callbacks', async () => {
    let registerProgress = () => {};
    const subscription = new Promise<UnlistenFn>((resolve) => {
      registerProgress = () => resolve(() => {});
    });
    vi.mocked(listen).mockReturnValue(subscription);
    vi.mocked(invoke).mockResolvedValue({ outputPath: 'C:\\Example.mp4' });

    const api = createTauriApi();
    const progress = vi.fn();
    const unsubscribe = api.subscribeDownloadProgress(progress);
    const download = api.downloadVideo(request);

    expect(invoke).not.toHaveBeenCalled();
    registerProgress();
    await expect(download).resolves.toEqual({ outputPath: 'C:\\Example.mp4' });
    expect(invoke).toHaveBeenCalledWith('download_video', { request });

    const [event, handleProgress] = vi.mocked(listen).mock.calls[0]!;
    const payload = { line: '[download] 50%' };
    expect(event).toBe('download-progress');
    handleProgress({ event, id: 1, payload });
    unsubscribe();
    handleProgress({ event, id: 2, payload });
    expect(progress).toHaveBeenCalledExactlyOnceWith(payload);

    await api.downloadVideo(request);
    expect(listen).toHaveBeenCalledTimes(1);
  });

  it('normalizes Rust command errors for the existing cancellation and error UI', async () => {
    vi.mocked(listen).mockResolvedValue(() => {});
    vi.mocked(invoke).mockRejectedValueOnce('Download canceled.');

    await expect(createTauriApi().downloadVideo(request)).rejects.toThrow(
      'Download canceled.',
    );
  });
});
