// Mesin wajah di browser untuk absen tanpa internet (F-11; SB9-F-02, SB9-F-07, D-40, D-42).
// Tiruan langsung ml/src/sb9_ml/engine.py: model ONNX yang sama (YuNet, MiniFASNetV2, SFace),
// pra-pemrosesan yang sama (src/ml/image.ts meniru Pillow), ambang dari paket offline (school_settings).
// Kesamaan dengan Python diuji di src/ml/engine.test.ts terhadap ml/tests/fixtures/parity.json.
import type * as Ort from 'onnxruntime-web';
import { crop, resizeBilinear, warpAffine, type RgbImage } from './image';

type OrtModule = typeof Ort;
export type ModelKey = 'detector' | 'recognizer' | 'liveness';

const DETECT_SIZE = 640;
const DETECT_STRIDES = [8, 16, 32] as const;
const SCORE_THRESHOLD = 0.9;
const NMS_THRESHOLD = 0.3;
const MIN_FACE_PX = 64;
const LIVENESS_SIZE = 80;
const LIVENESS_SCALE = 2.7;
const LIVENESS_REAL_INDEX = 1;
const EMBED_SIZE = 112;
const ALIGN_TEMPLATE: [number, number][] = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
];

export interface Face {
  box: [number, number, number, number];
  score: number;
  landmarks: [number, number][];
}

export interface Verification {
  face: Face;
  liveness: number;
  similarity: number;
  embedding: number[];
}

/** Error wajah: `code` sama dengan server (sb9_ml), pesan siap tampil (SDBM-UI-03). */
export class FaceError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export class NoFaceError extends FaceError {
  constructor() {
    super('no_face', 'Gagal: Wajah tidak terdeteksi. Hadapkan wajah ke kamera dengan cahaya cukup.');
  }
}
export class MultipleFacesError extends FaceError {
  constructor(readonly count: number) {
    super('multiple_faces', 'Gagal: Terdeteksi lebih dari satu wajah. Pastikan hanya Anda yang ada di depan kamera.');
  }
}
export class FaceTooSmallError extends FaceError {
  constructor() {
    super('face_too_small', 'Gagal: Wajah terlalu jauh. Dekatkan wajah ke kamera.');
  }
}
export class SpoofError extends FaceError {
  constructor(readonly liveness: number) {
    super('liveness_failed', 'Gagal: Terindikasi penggunaan media fisik/digital (Anti-spoofing Triggered)');
  }
}
export class FaceMismatchError extends FaceError {
  constructor(readonly similarity: number) {
    super('face_mismatch', 'Gagal: Wajah tidak cocok dengan data induk terdaftar');
  }
}

/** SB9-F-02: cosine similarity (−1..1). */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return Math.max(-1, Math.min(1, dot / Math.sqrt(na * nb)));
}

export function bestSimilarity(embedding: ArrayLike<number>, samples: ArrayLike<number>[]): number {
  if (samples.length === 0) throw new Error('Belum ada sampel wajah');
  return Math.max(...samples.map((s) => cosine(embedding, s)));
}

function iou(a: number[], b: number[]): number {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const inter = w * h;
  const union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter;
  return inter / Math.max(union, 1e-9);
}

/** Transformasi kemiripan 2D kuadrat terkecil (Umeyama tanpa pantulan): src → dst, 2×3. */
function similarityTransform(src: [number, number][], dst: [number, number][]): number[] {
  const n = src.length;
  const mean = (pts: [number, number][]) => pts.reduce(([sx, sy], [x, y]) => [sx + x / n, sy + y / n], [0, 0]);
  const [sx, sy] = mean(src);
  const [dx, dy] = mean(dst);
  let num1 = 0;
  let num2 = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const x = src[i][0] - sx;
    const y = src[i][1] - sy;
    const u = dst[i][0] - dx;
    const v = dst[i][1] - dy;
    num1 += x * u + y * v;
    num2 += x * v - y * u;
    den += x * x + y * y;
  }
  const a = num1 / den;
  const b = num2 / den;
  return [a, -b, dx - (a * sx - b * sy), b, a, dy - (b * sx + a * sy)];
}

function invertAffine([a, b, c, d, e, f]: number[]): number[] {
  const det = a * e - b * d;
  return [e / det, -b / det, (b * f - c * e) / det, -d / det, a / det, (c * d - a * f) / det];
}

/** Gambar RGB → tensor 1×3×H×W float (urutan kanal BGR atau RGB, nilai 0–255). */
function toTensor(ort: OrtModule, img: RgbImage, bgr: boolean, size = { width: img.width, height: img.height }): Ort.Tensor {
  const { width, height } = size;
  const plane = width * height;
  const out = new Float32Array(3 * plane);
  for (let y = 0; y < Math.min(img.height, height); y++) {
    for (let x = 0; x < Math.min(img.width, width); x++) {
      const p = (y * img.width + x) * 3;
      const o = y * width + x;
      const r = img.data[p];
      const g = img.data[p + 1];
      const b = img.data[p + 2];
      out[o] = bgr ? b : r;
      out[plane + o] = g;
      out[2 * plane + o] = bgr ? r : b;
    }
  }
  return new ort.Tensor('float32', out, [1, 3, height, width]);
}

export class FaceEngine {
  constructor(
    private readonly ort: OrtModule,
    private readonly detector: Ort.InferenceSession,
    private readonly recognizer: Ort.InferenceSession,
    private readonly livenessModel: Ort.InferenceSession,
  ) {}

  /** SB9-F-02: semua wajah skor ≥ 0,9, skor tertinggi dulu (sama dengan detect_all Python). */
  async detectAll(image: RgbImage): Promise<Face[]> {
    const scale = DETECT_SIZE / Math.max(image.width, image.height);
    const newW = Math.max(1, Math.round(image.width * scale));
    const newH = Math.max(1, Math.round(image.height * scale));
    const resized = resizeBilinear(image, newW, newH);
    const input = toTensor(this.ort, resized, true, { width: DETECT_SIZE, height: DETECT_SIZE });
    const out = await this.detector.run({ input });
    const boxes: number[][] = [];
    const points: [number, number][][] = [];
    const scores: number[] = [];
    for (const stride of DETECT_STRIDES) {
      const cols = DETECT_SIZE / stride;
      const cls = out[`cls_${stride}`].data as Float32Array;
      const obj = out[`obj_${stride}`].data as Float32Array;
      const bbox = out[`bbox_${stride}`].data as Float32Array;
      const kps = out[`kps_${stride}`].data as Float32Array;
      for (let i = 0; i < cls.length; i++) {
        const score = Math.sqrt(Math.min(Math.max(cls[i], 0), 1) * Math.min(Math.max(obj[i], 0), 1));
        if (score < SCORE_THRESHOLD) continue;
        const row = Math.floor(i / cols);
        const col = i % cols;
        const cx = (col + bbox[i * 4]) * stride;
        const cy = (row + bbox[i * 4 + 1]) * stride;
        const bw = Math.exp(bbox[i * 4 + 2]) * stride;
        const bh = Math.exp(bbox[i * 4 + 3]) * stride;
        boxes.push([(cx - bw / 2) / scale, (cy - bh / 2) / scale, (cx + bw / 2) / scale, (cy + bh / 2) / scale]);
        const pts: [number, number][] = [];
        for (let k = 0; k < 5; k++) pts.push([((kps[i * 10 + 2 * k] + col) * stride) / scale, ((kps[i * 10 + 2 * k + 1] + row) * stride) / scale]);
        points.push(pts);
        scores.push(score);
      }
    }
    const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
    const keep: number[] = [];
    for (const i of order) if (keep.every((k) => iou(boxes[i], boxes[k]) <= NMS_THRESHOLD)) keep.push(i);
    return keep.map((i) => ({
      box: [Math.max(0, boxes[i][0]), Math.max(0, boxes[i][1]), Math.min(image.width, boxes[i][2]), Math.min(image.height, boxes[i][3])],
      score: scores[i],
      landmarks: points[i],
    }));
  }

  /** SB9-F-02: tepat satu wajah yang cukup besar. */
  async detect(image: RgbImage): Promise<Face> {
    const faces = await this.detectAll(image);
    if (faces.length === 0) throw new NoFaceError();
    if (faces.length > 1) throw new MultipleFacesError(faces.length);
    if (faces[0].box[3] - faces[0].box[1] < MIN_FACE_PX) throw new FaceTooSmallError();
    return faces[0];
  }

  /** SB9-F-07: peluang wajah asli 0–1 (potongan 2,7× kotak wajah, 80×80, BGR). */
  async checkLiveness(image: RgbImage, face: Face): Promise<number> {
    const x = Math.trunc(face.box[0]);
    const y = Math.trunc(face.box[1]);
    const boxW = Math.trunc(face.box[2] - face.box[0]);
    const boxH = Math.trunc(face.box[3] - face.box[1]);
    const scale = Math.min((image.height - 1) / boxH, (image.width - 1) / boxW, LIVENESS_SCALE);
    const newW = boxW * scale;
    const newH = boxH * scale;
    const cx = x + boxW / 2;
    const cy = y + boxH / 2;
    const x1 = Math.max(0, Math.trunc(cx - newW / 2));
    const y1 = Math.max(0, Math.trunc(cy - newH / 2));
    const x2 = Math.min(image.width - 1, Math.trunc(cx + newW / 2));
    const y2 = Math.min(image.height - 1, Math.trunc(cy + newH / 2));
    const patch = resizeBilinear(crop(image, x1, y1, x2, y2), LIVENESS_SIZE, LIVENESS_SIZE);
    const out = await this.livenessModel.run({ input: toTensor(this.ort, patch, true) });
    const logits = Array.from(out.output.data as Float32Array);
    const max = Math.max(...logits);
    const exp = logits.map((v) => Math.exp(v - max));
    return exp[LIVENESS_REAL_INDEX] / exp.reduce((s, v) => s + v, 0);
  }

  /** SB9-F-02: embedding SFace 128 angka, panjang 1. */
  async embed(image: RgbImage, face: Face): Promise<number[]> {
    const inverse = invertAffine(similarityTransform(face.landmarks, ALIGN_TEMPLATE));
    const aligned = warpAffine(image, inverse, EMBED_SIZE, EMBED_SIZE);
    const out = await this.recognizer.run({ data: toTensor(this.ort, aligned, false) });
    const vector = Array.from(out.fc1.data as Float32Array);
    const norm = Math.sqrt(vector.reduce((s, v) => s + v * v, 0));
    return vector.map((v) => v / norm);
  }

  /** SB9-F-02/F-07: liveness dulu, lalu kemiripan tertinggi terhadap sampel (= sb9_ml.verify). */
  async verify(image: RgbImage, samples: ArrayLike<number>[], thresholds: { liveness: number; face: number }): Promise<Verification> {
    const face = await this.detect(image);
    const liveness = await this.checkLiveness(image, face);
    if (liveness < thresholds.liveness) throw new SpoofError(liveness);
    const embedding = await this.embed(image, face);
    const similarity = bestSimilarity(embedding, samples);
    if (similarity < thresholds.face) throw new FaceMismatchError(similarity);
    return { face, liveness, similarity, embedding };
  }
}

/** Muat ketiga model sekali. `ort` = onnxruntime-web (browser: 'onnxruntime-web/wasm'). */
export async function createFaceEngine(ort: OrtModule, load: (key: ModelKey) => Promise<Uint8Array | ArrayBuffer>): Promise<FaceEngine> {
  const session = async (key: ModelKey) => {
    const bytes = await load(key);
    return ort.InferenceSession.create(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), { executionProviders: ['wasm'] });
  };
  const [detector, recognizer, liveness] = await Promise.all([session('detector'), session('recognizer'), session('liveness')]);
  return new FaceEngine(ort, detector, recognizer, liveness);
}
