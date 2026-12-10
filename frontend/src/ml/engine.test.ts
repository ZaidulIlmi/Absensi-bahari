// @vitest-environment node
// F-11 (SB9-F-02, SB9-F-07): pipeline wajah browser (onnxruntime-web) memberi hasil yang sama dengan
// pipeline Python (`ml/tests/fixtures/parity.json` → `pipeline`) untuk foto uji yang sama, dan
// keputusan absen offline (liveness ≥ 0,50, cosine ≥ 0,60) sama dengan server.
import * as ort from 'onnxruntime-web';
import { beforeAll, describe, expect, it } from 'vitest';
import { cosine, createFaceEngine, FaceMismatchError, MultipleFacesError, NoFaceError, SpoofError, type FaceEngine } from './engine';
import type { RgbImage } from './image';
import { loadPhoto, modelBytes, pipelineFixture } from './testPhotos';

const FILES = {
  detector: 'face_detection_yunet_2023mar.onnx',
  recognizer: 'face_recognition_sface_2021dec.onnx',
  liveness: 'MiniFASNetV2.onnx',
};
const PIPELINE = pipelineFixture();
let engine: FaceEngine;

beforeAll(async () => {
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  engine = await createFaceEngine(ort, async (key) => modelBytes(FILES[key]));
}, 60_000);

function sideBySide(a: RgbImage, b: RgbImage): RgbImage {
  const height = Math.max(a.height, b.height);
  const width = a.width + b.width;
  const data = new Uint8ClampedArray(width * height * 3);
  for (const [img, offset] of [
    [a, 0],
    [b, a.width],
  ] as const) {
    for (let y = 0; y < img.height; y++) {
      data.set(img.data.subarray(y * img.width * 3, (y + 1) * img.width * 3), (y * width + offset) * 3);
    }
  }
  return { width, height, data };
}

describe('pipeline wajah browser = pipeline Python', () => {
  it.each(Object.keys(PIPELINE))('%s: kotak, titik, liveness, embedding mendekati Python', async (name) => {
    const expected = PIPELINE[name];
    const image = loadPhoto(name);
    expect([image.width, image.height]).toEqual(expected.size);
    const face = await engine.detect(image);
    face.box.forEach((v, i) => expect(Math.abs(v - expected.box[i])).toBeLessThan(1));
    face.landmarks.forEach(([x, y], i) => {
      expect(Math.abs(x - expected.landmarks[i][0])).toBeLessThan(1);
      expect(Math.abs(y - expected.landmarks[i][1])).toBeLessThan(1);
    });
    const liveness = await engine.checkLiveness(image, face);
    expect(Math.abs(liveness - expected.liveness)).toBeLessThan(0.01);
    expect(liveness >= 0.5).toBe(expected.liveness >= 0.5);
    const embedding = await engine.embed(image, face);
    expect(embedding).toHaveLength(128);
    expect(cosine(embedding, expected.embedding)).toBeGreaterThanOrEqual(0.999);
  }, 60_000);
});

describe('keputusan absen offline (sama dengan server)', () => {
  const samples = () => [PIPELINE['obama_2005.jpg'].embedding];

  it('wajah terdaftar lolos (cosine ≥ 0,60, liveness ≥ 0,50)', async () => {
    const result = await engine.verify(loadPhoto('obama_2012.jpg'), samples(), { liveness: 0.5, face: 0.6 });
    expect(result.similarity).toBeGreaterThanOrEqual(0.6);
    expect(result.liveness).toBeGreaterThanOrEqual(0.5);
    expect(result.embedding).toHaveLength(128);
  }, 60_000);

  it('orang lain ditolak: wajah tidak cocok', async () => {
    await expect(engine.verify(loadPhoto('biden_2021.jpg'), samples(), { liveness: 0.5, face: 0.6 })).rejects.toBeInstanceOf(
      FaceMismatchError,
    );
  }, 60_000);

  it('foto cetak ditolak liveness', async () => {
    const error = await engine.verify(loadPhoto('spoof_F1.jpg'), samples(), { liveness: 0.5, face: 0.6 }).catch((e) => e);
    expect(error).toBeInstanceOf(SpoofError);
    expect(error.code).toBe('liveness_failed');
    expect(error.message).toBe('Gagal: Terindikasi penggunaan media fisik/digital (Anti-spoofing Triggered)');
  }, 60_000);

  it('0 wajah dan 2 wajah ditolak', async () => {
    const gray: RgbImage = { width: 640, height: 480, data: new Uint8ClampedArray(640 * 480 * 3).fill(128) };
    await expect(engine.detect(gray)).rejects.toBeInstanceOf(NoFaceError);
    const two = sideBySide(loadPhoto('obama_2005.jpg'), loadPhoto('real_T1.jpg'));
    const error = await engine.detect(two).catch((e) => e);
    expect(error).toBeInstanceOf(MultipleFacesError);
    expect(error.message).toContain('lebih dari satu wajah');
  }, 60_000);

  it('verifikasi offline ≤ 3 detik (Node, wasm 1 thread)', async () => {
    const image = loadPhoto('obama_2012.jpg');
    const start = performance.now();
    await engine.verify(image, samples(), { liveness: 0.5, face: 0.6 });
    expect(performance.now() - start).toBeLessThanOrEqual(3000);
  }, 60_000);
});
