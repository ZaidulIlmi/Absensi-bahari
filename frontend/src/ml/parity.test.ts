// @vitest-environment node
// F-08 (SB9-F-02, SB9-F-07): onnxruntime-web harus menghasilkan angka yang sama dengan ONNX Runtime
// Python untuk file ONNX yang sama (BUILD_PLAN bagian A). Fixture dibuat `python -m sb9_ml.parity
// --write` (ml/tests/fixtures/parity.json); model diunduh `python -m sb9_ml.download`.
// Masukan dibuat ulang dengan rumus yang sama: nilai[i] = (i × A + B) mod 256.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web';
import { beforeAll, describe, expect, it } from 'vitest';

const ML = resolve(__dirname, '../../../ml');
const MODELS = {
  detector: 'face_detection_yunet_2023mar.onnx',
  recognizer: 'face_recognition_sface_2021dec.onnx',
  liveness: 'MiniFASNetV2.onnx',
} as const;
type ModelKey = keyof typeof MODELS;

interface Fixture {
  tolerance: number;
  yunet_head: number;
  formulas: Record<ModelKey, { shape: number[]; a: number; b: number }>;
  outputs: Record<string, number[]>;
}

const fixture = JSON.parse(readFileSync(resolve(ML, 'tests/fixtures/parity.json'), 'utf-8')) as Fixture;

function input(key: ModelKey): ort.Tensor {
  const { shape, a, b } = fixture.formulas[key];
  const size = shape.reduce((n, d) => n * d, 1);
  const data = new Float32Array(size);
  for (let i = 0; i < size; i++) data[i] = (i * a + b) % 256;
  return new ort.Tensor('float32', data, shape);
}

async function run(key: ModelKey, inputName: string) {
  const path = resolve(ML, 'models', MODELS[key]);
  if (!existsSync(path)) throw new Error(`${path} belum ada. Jalankan: python -m sb9_ml.download`);
  const session = await ort.InferenceSession.create(readFileSync(path), { executionProviders: ['wasm'] });
  return session.run({ [inputName]: input(key) });
}

function expectClose(actual: ArrayLike<number>, expected: number[], label: string) {
  expect(actual.length, label).toBeGreaterThanOrEqual(expected.length);
  let worst = 0;
  expected.forEach((value, i) => {
    worst = Math.max(worst, Math.abs(Number(actual[i]) - value));
  });
  expect(worst, `${label}: selisih terbesar ${worst}`).toBeLessThanOrEqual(fixture.tolerance);
}

beforeAll(() => {
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error'; // SFace memicu peringatan "initializer in graph inputs" yang tidak berbahaya
});

describe('kesamaan ONNX Runtime Python ↔ onnxruntime-web (F-08)', () => {
  it('toleransi ditulis di fixture: 0,001 per angka', () => {
    expect(fixture.tolerance).toBe(0.001);
  });

  it('SFace: embedding 128 angka sama, cosine ≥ 0,9999', async () => {
    const out = (await run('recognizer', 'data')).fc1.data as Float32Array;
    const expected = fixture.outputs['recognizer.fc1'];
    expectClose(out, expected, 'recognizer.fc1');
    let dot = 0;
    let na = 0;
    let nb = 0;
    expected.forEach((v, i) => {
      dot += v * out[i];
      na += v * v;
      nb += out[i] * out[i];
    });
    expect(dot / Math.sqrt(na * nb)).toBeGreaterThanOrEqual(0.9999);
  }, 60_000);

  it('MiniFASNetV2: 3 logit liveness sama', async () => {
    const out = (await run('liveness', 'input')).output.data as Float32Array;
    expectClose(out, fixture.outputs['liveness.output'], 'liveness.output');
  }, 60_000);

  it('YuNet: 12 keluaran deteksi sama (64 angka pertama dan jumlahnya)', async () => {
    const outputs = await run('detector', 'input');
    const names = Object.keys(outputs);
    expect(names).toHaveLength(12);
    for (const name of names) {
      const data = outputs[name].data as Float32Array;
      expectClose(data, fixture.outputs[`detector.${name}.head`], `detector.${name}.head`);
      const sum = data.reduce((s, v) => s + v, 0);
      const expectedSum = fixture.outputs[`detector.${name}.sum`][0];
      // Jumlah ribuan angka: toleransi relatif kecil (urutan penjumlahan float32 berbeda).
      expect(Math.abs(sum - expectedSum), `detector.${name}.sum`).toBeLessThanOrEqual(
        Math.max(fixture.tolerance, Math.abs(expectedSum) * 1e-4),
      );
    }
  }, 60_000);
});
