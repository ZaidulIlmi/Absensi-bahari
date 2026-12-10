// F-11: operasi gambar pipeline wajah browser (meniru Pillow di ml/src/sb9_ml/engine.py).
import { describe, expect, it } from 'vitest';
import { crop, fromRgba, resizeBilinear, warpAffine, type RgbImage } from './image';

function image(width: number, height: number, fill: (x: number, y: number) => [number, number, number]): RgbImage {
  const data = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(fill(x, y), (y * width + x) * 3);
  }
  return { width, height, data };
}

const pixel = (img: RgbImage, x: number, y: number) => Array.from(img.data.slice((y * img.width + x) * 3, (y * img.width + x) * 3 + 3));

describe('operasi gambar', () => {
  it('RGBA kanvas → RGB', () => {
    const rgba = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
    const rgb = fromRgba(rgba, 2, 1);
    expect(Array.from(rgb.data)).toEqual([10, 20, 30, 40, 50, 60]);
  });

  it('ukuran sama: salinan', () => {
    const src = image(3, 2, (x, y) => [x * 10, y * 10, 5]);
    expect(Array.from(resizeBilinear(src, 3, 2).data)).toEqual(Array.from(src.data));
  });

  it('perkecil 2×: rata-rata blok (filter segitiga Pillow)', () => {
    const src = image(4, 4, (x) => [x < 2 ? 0 : 200, 100, 50]);
    const out = resizeBilinear(src, 2, 2);
    expect(out.width).toBe(2);
    expect(pixel(out, 0, 0)[0]).toBeLessThan(40);
    expect(pixel(out, 1, 0)[0]).toBeGreaterThan(160);
    expect(pixel(out, 0, 1)[1]).toBe(100);
  });

  it('perbesar warna rata tetap rata', () => {
    const out = resizeBilinear(image(2, 2, () => [80, 90, 100]), 7, 5);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) expect(pixel(out, x, y)).toEqual([80, 90, 100]);
  });

  it('potong inklusif', () => {
    const src = image(5, 5, (x, y) => [x, y, 0]);
    const out = crop(src, 1, 2, 3, 4);
    expect([out.width, out.height]).toEqual([3, 3]);
    expect(pixel(out, 0, 0)).toEqual([1, 2, 0]);
    expect(pixel(out, 2, 2)).toEqual([3, 4, 0]);
  });

  it('warp afin identitas dan geser; di luar gambar hitam', () => {
    const src = image(4, 4, (x, y) => [x * 50, y * 50, 7]);
    expect(Array.from(warpAffine(src, [1, 0, 0, 0, 1, 0], 4, 4).data)).toEqual(Array.from(src.data));
    const shifted = warpAffine(src, [1, 0, 1, 0, 1, 0], 4, 4); // keluaran x ← masukan x+1
    expect(pixel(shifted, 0, 0)).toEqual([50, 0, 7]);
    expect(pixel(shifted, 3, 0)).toEqual([0, 0, 0]);
  });
});
