// F-12 (SB9-NF-03): dekode QR kartu siswa dari satu bingkai kamera ≤ 1 detik.
import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDecoder, decodeImageData } from './decoder';

/** Gambar QR (hitam di atas putih, bingkai 640×480) seperti satu frame kamera. */
function qrFrame(text: string, width = 640, height = 480, moduleSize = 8): ImageData {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const left = Math.floor((width - size * moduleSize) / 2);
  const top = Math.floor((height - size * moduleSize) / 2);
  for (let y = 0; y < size * moduleSize; y++) {
    for (let x = 0; x < size * moduleSize; x++) {
      if (qr.modules.get(Math.floor(y / moduleSize), Math.floor(x / moduleSize))) {
        const i = ((top + y) * width + left + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
    }
  }
  return { data, width, height, colorSpace: 'srgb' } as ImageData;
}

describe('decodeImageData', () => {
  it('membaca kode kartu 32 karakter (format kode server, D-36)', () => {
    const token = 'k3J9_xQ2-ZpLm8vNw4TbYc0aRf6HsUeD';
    expect(decodeImageData(qrFrame(token))).toBe(token);
  });

  it('bingkai tanpa QR → null', () => {
    const blank = { data: new Uint8ClampedArray(320 * 240 * 4).fill(200), width: 320, height: 240 } as ImageData;
    expect(decodeImageData(blank)).toBeNull();
  });

  it('SB9-NF-03: satu bingkai 640×480 didekode < 1 detik', () => {
    const frame = qrFrame('k3J9_xQ2-ZpLm8vNw4TbYc0aRf6HsUeD');
    const start = performance.now();
    for (let i = 0; i < 5; i++) decodeImageData(frame);
    const perFrame = (performance.now() - start) / 5;
    expect(perFrame).toBeLessThan(1000);
  });
});

describe('createDecoder', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('memakai BarcodeDetector bawaan bila mendukung qr_code', async () => {
    const detect = vi.fn(async () => [{ rawValue: 'tok-ahmad' }]);
    class FakeDetector {
      static getSupportedFormats = async () => ['qr_code', 'ean_13'];
      detect = detect;
    }
    vi.stubGlobal('BarcodeDetector', FakeDetector);
    const decoder = await createDecoder();
    expect(await decoder.decode(document.createElement('canvas'))).toBe('tok-ahmad');
    expect(detect).toHaveBeenCalled();
  });

  it('tanpa BarcodeDetector (atau tanpa qr_code) → jsQR pada gambar kanvas', async () => {
    class NoQr {
      static getSupportedFormats = async () => ['ean_13'];
      detect = vi.fn();
    }
    vi.stubGlobal('BarcodeDetector', NoQr);
    const frame = qrFrame('tok-bunga', 320, 320, 6);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      getImageData: () => frame,
    } as unknown as CanvasRenderingContext2D);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    expect(await (await createDecoder()).decode(canvas)).toBe('tok-bunga');
  });

  it('BarcodeDetector gagal saat memindai → jsQR sebagai cadangan', async () => {
    class Broken {
      static getSupportedFormats = async () => ['qr_code'];
      detect = vi.fn(async () => {
        throw new Error('rusak');
      });
    }
    vi.stubGlobal('BarcodeDetector', Broken);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(await (await createDecoder()).decode(document.createElement('canvas'))).toBeNull();
  });
});
