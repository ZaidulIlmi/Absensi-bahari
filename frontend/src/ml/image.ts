// Operasi gambar pipeline wajah di browser (F-11; SB9-F-02, D-42). Meniru Pillow yang dipakai
// server (ml/src/sb9_ml/engine.py) agar embedding browser dan server bisa dibandingkan:
// - resizeBilinear = Image.resize(BILINEAR): filter segitiga dengan anti-alias saat memperkecil,
//   koefisien titik tetap 22 bit, horizontal lalu vertikal (Pillow Resample.c);
// - warpAffine = Image.transform(AFFINE, BILINEAR): pusat piksel +0,5, di luar gambar = hitam
//   (Pillow Geometry.c).

export interface RgbImage {
  width: number;
  height: number;
  /** RGB berurutan, 3 byte per piksel. */
  data: Uint8ClampedArray;
}

const PRECISION_BITS = 32 - 8 - 2;
const HALF = 1 << (PRECISION_BITS - 1);
const ONE = 1 << PRECISION_BITS;

/** Data kanvas (RGBA) → RGB. */
export function fromRgba(rgba: Uint8ClampedArray, width: number, height: number): RgbImage {
  const data = new Uint8ClampedArray(width * height * 3);
  for (let i = 0, j = 0; i < width * height; i++, j += 4) {
    data[i * 3] = rgba[j];
    data[i * 3 + 1] = rgba[j + 1];
    data[i * 3 + 2] = rgba[j + 2];
  }
  return { width, height, data };
}

interface Coefficients {
  bounds: Int32Array; // [xmin, count] per piksel keluaran
  weights: Int32Array; // ksize per piksel keluaran
  ksize: number;
}

function coefficients(inSize: number, outSize: number): Coefficients {
  const scale = inSize / outSize;
  const filterScale = Math.max(scale, 1);
  const support = filterScale; // bilinear: support 1,0
  const ksize = Math.ceil(support) * 2 + 1;
  const bounds = new Int32Array(outSize * 2);
  const weights = new Int32Array(outSize * ksize);
  const temp = new Float64Array(ksize);
  for (let xx = 0; xx < outSize; xx++) {
    const center = (xx + 0.5) * scale;
    const ss = 1 / filterScale;
    const xmin = Math.max(Math.trunc(center - support + 0.5), 0);
    const xmax = Math.min(Math.trunc(center + support + 0.5), inSize) - xmin;
    let total = 0;
    for (let x = 0; x < xmax; x++) {
      const w = Math.max(0, 1 - Math.abs((x + xmin - center + 0.5) * ss));
      temp[x] = w;
      total += w;
    }
    for (let x = 0; x < xmax; x++) {
      const w = total !== 0 ? temp[x] / total : 0;
      weights[xx * ksize + x] = w < 0 ? Math.trunc(-0.5 + w * ONE) : Math.trunc(0.5 + w * ONE);
    }
    bounds[xx * 2] = xmin;
    bounds[xx * 2 + 1] = xmax;
  }
  return { bounds, weights, ksize };
}

const clip8 = (value: number) => {
  const v = Math.floor(value / ONE); // geser kanan 22 bit (nilai bisa > 2^31, jadi bukan >>)
  return v < 0 ? 0 : v > 255 ? 255 : v;
};

function horizontal(src: RgbImage, outWidth: number): RgbImage {
  const { bounds, weights, ksize } = coefficients(src.width, outWidth);
  const data = new Uint8ClampedArray(outWidth * src.height * 3);
  for (let y = 0; y < src.height; y++) {
    const row = y * src.width * 3;
    for (let xx = 0; xx < outWidth; xx++) {
      const xmin = bounds[xx * 2];
      const count = bounds[xx * 2 + 1];
      let r = HALF;
      let g = HALF;
      let b = HALF;
      for (let x = 0; x < count; x++) {
        const k = weights[xx * ksize + x];
        const p = row + (x + xmin) * 3;
        r += src.data[p] * k;
        g += src.data[p + 1] * k;
        b += src.data[p + 2] * k;
      }
      const o = (y * outWidth + xx) * 3;
      data[o] = clip8(r);
      data[o + 1] = clip8(g);
      data[o + 2] = clip8(b);
    }
  }
  return { width: outWidth, height: src.height, data };
}

function vertical(src: RgbImage, outHeight: number): RgbImage {
  const { bounds, weights, ksize } = coefficients(src.height, outHeight);
  const data = new Uint8ClampedArray(src.width * outHeight * 3);
  for (let yy = 0; yy < outHeight; yy++) {
    const ymin = bounds[yy * 2];
    const count = bounds[yy * 2 + 1];
    for (let x = 0; x < src.width; x++) {
      let r = HALF;
      let g = HALF;
      let b = HALF;
      for (let y = 0; y < count; y++) {
        const k = weights[yy * ksize + y];
        const p = ((y + ymin) * src.width + x) * 3;
        r += src.data[p] * k;
        g += src.data[p + 1] * k;
        b += src.data[p + 2] * k;
      }
      const o = (yy * src.width + x) * 3;
      data[o] = clip8(r);
      data[o + 1] = clip8(g);
      data[o + 2] = clip8(b);
    }
  }
  return { width: src.width, height: outHeight, data };
}

/** Pillow `Image.resize((w, h), BILINEAR)`. */
export function resizeBilinear(src: RgbImage, width: number, height: number): RgbImage {
  let out = src;
  if (width !== src.width) out = horizontal(out, width);
  if (height !== src.height) out = vertical(out, height);
  return out === src ? { width: src.width, height: src.height, data: src.data.slice() } : out;
}

/** numpy `image[y1:y2+1, x1:x2+1]` (batas inklusif). */
export function crop(src: RgbImage, x1: number, y1: number, x2: number, y2: number): RgbImage {
  const width = x2 - x1 + 1;
  const height = y2 - y1 + 1;
  const data = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y++) {
    const start = ((y + y1) * src.width + x1) * 3;
    data.set(src.data.subarray(start, start + width * 3), y * width * 3);
  }
  return { width, height, data };
}

/**
 * Pillow `Image.transform((w, h), AFFINE, data=(a, b, c, d, e, f), BILINEAR)`: piksel keluaran
 * (x, y) diambil dari masukan (a·(x+½) + b·(y+½) + c, d·(x+½) + e·(y+½) + f).
 */
export function warpAffine(src: RgbImage, m: readonly number[], width: number, height: number): RgbImage {
  const [a, b, c, d, e, f] = m;
  const data = new Uint8ClampedArray(width * height * 3);
  const clampX = (v: number) => (v < 0 ? 0 : v >= src.width ? src.width - 1 : v);
  const clampY = (v: number) => (v < 0 ? 0 : v >= src.height ? src.height - 1 : v);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let xin = a * (x + 0.5) + b * (y + 0.5) + c;
      let yin = d * (x + 0.5) + e * (y + 0.5) + f;
      if (xin < 0 || xin >= src.width || yin < 0 || yin >= src.height) continue; // hitam
      xin -= 0.5;
      yin -= 0.5;
      const x0 = Math.floor(xin);
      const y0 = Math.floor(yin);
      const dx = xin - x0;
      const dy = yin - y0;
      const row0 = clampY(y0) * src.width;
      const hasRow1 = y0 + 1 >= 0 && y0 + 1 < src.height;
      const row1 = hasRow1 ? (y0 + 1) * src.width : row0;
      const c0 = clampX(x0);
      const c1 = clampX(x0 + 1);
      const o = (y * width + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        const p00 = src.data[(row0 + c0) * 3 + ch];
        const p01 = src.data[(row0 + c1) * 3 + ch];
        const top = p00 + (p01 - p00) * dx;
        let bottom = top;
        if (hasRow1) {
          const p10 = src.data[(row1 + c0) * 3 + ch];
          const p11 = src.data[(row1 + c1) * 3 + ch];
          bottom = p10 + (p11 - p10) * dx;
        }
        data[o + ch] = Math.trunc(top + (bottom - top) * dy);
      }
    }
  }
  return { width, height, data };
}
