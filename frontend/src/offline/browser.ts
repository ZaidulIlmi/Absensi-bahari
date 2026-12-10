// Bagian absen offline yang hanya jalan di browser sungguhan (F-11): kanvas dan onnxruntime-web
// versi wasm. Diuji lewat Playwright (e2e/offline.spec.ts); di Vitest modul ini ditiru.
import { createFaceEngine, type FaceEngine } from '../ml/engine';
import { fromRgba, type RgbImage } from '../ml/image';
import { modelBytes, type StoredPack } from './pack';

let engine: Promise<FaceEngine> | null = null;

/** Muat model dari Cache Storage sekali (tanpa internet), wasm dari /ort/ (di-cache service worker). */
export function loadFaceEngine(pack: StoredPack): Promise<FaceEngine> {
  engine ??= (async () => {
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.wasmPaths = '/ort/';
    ort.env.wasm.numThreads = 1; // tanpa SharedArrayBuffer (tidak butuh cross-origin isolation)
    ort.env.logLevel = 'error';
    return createFaceEngine(ort, async (key) => {
      const model = pack.models.find((m) => m.key === key);
      if (!model) throw new Error(`Model ${key} tidak ada di paket offline`);
      return modelBytes(model);
    });
  })().catch((error) => {
    engine = null;
    throw error;
  });
  return engine;
}

/** Foto kamera (data URL JPEG) → piksel RGB. */
export async function dataUrlToRgb(dataUrl: string): Promise<RgbImage> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return fromRgba(data, canvas.width, canvas.height);
}
