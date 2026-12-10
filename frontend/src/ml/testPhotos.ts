// Pembaca foto uji untuk tes pipeline wajah di Node (F-11). Memakai piksel RGB yang ditulis Python
// (`python -m sb9_ml.parity --write-rgb`, hasil `sb9_ml.load_image` = Pillow + EXIF) agar tes hanya
// membandingkan pipeline, bukan pembaca JPEG. Bukan kode aplikasi (kamera di browser sudah berupa piksel).
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RgbImage } from './image';

export const ML_DIR = resolve(__dirname, '../../../ml');

export interface PipelineFixture {
  size: [number, number];
  box: [number, number, number, number];
  landmarks: [number, number][];
  score: number;
  liveness: number;
  embedding: number[];
}

export function pipelineFixture(): Record<string, PipelineFixture> {
  const fixture = JSON.parse(readFileSync(resolve(ML_DIR, 'tests/fixtures/parity.json'), 'utf-8'));
  return fixture.pipeline;
}

const FIXTURE = pipelineFixture();

export function loadPhoto(name: string): RgbImage {
  const path = resolve(ML_DIR, 'tests/data', name.replace(/\.jpg$/, '.rgb'));
  if (!existsSync(path)) {
    throw new Error(`${path} belum ada. Jalankan di ml/: python -m sb9_ml.download --test-data && python -m sb9_ml.parity --write-rgb`);
  }
  const [width, height] = FIXTURE[name].size;
  return { width, height, data: new Uint8ClampedArray(readFileSync(path)) };
}

export function modelBytes(file: string): Uint8Array {
  const path = resolve(ML_DIR, 'models', file);
  if (!existsSync(path)) throw new Error(`${path} belum ada. Jalankan di ml/: python -m sb9_ml.download`);
  return new Uint8Array(readFileSync(path));
}
