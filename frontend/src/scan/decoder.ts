// Dekoder QR kartu siswa (F-12; SB9-F-03, SB9-NF-03 ≤ 1 detik). Memakai BarcodeDetector bawaan
// peramban bila ada (Chrome Android), selain itu jsQR (JavaScript murni, Apache-2.0) pada gambar
// bingkai persegi dari kamera.
import jsQR from 'jsqr';

export interface Decoder {
  decode(canvas: HTMLCanvasElement): Promise<string | null>;
}

/** Dekode satu gambar (RGBA). Null bila tidak ada QR yang terbaca. */
export function decodeImageData(image: ImageData): string | null {
  const found = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
  return found?.data ? found.data : null;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

type BarcodeDetectorCtor = {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

function jsQrDecoder(): Decoder {
  return {
    async decode(canvas) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      return decodeImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
    },
  };
}

/** Pilih dekoder tercepat yang tersedia di perangkat. */
export async function createDecoder(): Promise<Decoder> {
  const Native = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (Native) {
    try {
      const formats = (await Native.getSupportedFormats?.()) ?? [];
      if (formats.includes('qr_code')) {
        const detector = new Native({ formats: ['qr_code'] });
        const fallback = jsQrDecoder();
        return {
          async decode(canvas) {
            try {
              const found = await detector.detect(canvas);
              return found[0]?.rawValue || null;
            } catch {
              return fallback.decode(canvas);
            }
          },
        };
      }
    } catch {
      // BarcodeDetector ada tetapi tidak bisa dipakai: pakai jsQR.
    }
  }
  return jsQrDecoder();
}
