// Tiruan kamera untuk tes (F-09): getUserMedia, video.play, dan canvas (jsdom tidak punya keduanya).
import { vi } from 'vitest';

export interface CameraMock {
  getUserMedia: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  restore: () => void;
}

export function mockCamera(options: { fail?: string } = {}): CameraMock {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  const getUserMedia = vi.fn(async () => {
    if (options.fail) throw new DOMException('kamera', options.fail);
    return stream;
  });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
  let n = 0;
  const toDataURL = vi
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockImplementation(() => `data:image/jpeg;base64,Rk9UTy${++n}`);
  return {
    getUserMedia,
    stop,
    restore: () => {
      play.mockRestore();
      getContext.mockRestore();
      toDataURL.mockRestore();
      Reflect.deleteProperty(navigator, 'mediaDevices');
    },
  };
}
