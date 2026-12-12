// D-55: motif gelombang dari logo sekolah (lumba-lumba di atas ombak). Diulang di tepi header, panel
// sekolah di halaman Masuk, dan tanda kecil di bawah judul halaman. Hiasan saja, jadi disembunyikan
// dari pembaca layar. Warna mengikuti token (`currentColor` dan `fill-primary`).
import { useState } from 'react';
import { Icon } from './icons';

/** Panjang satu periode ombak (satuan viewBox). Gambar berisi dua periode agar bisa mengalir tanpa putus. */
const PERIOD = 1200;

/** Satu titik ombak: [posisi sepanjang tepi, jarak dari tepi panel]. */
type Point = readonly [number, number];

export interface SeaLayer {
  name: 'far' | 'mid' | 'front';
  points: Point[];
}

/** Bilangan acak berbenih (mulberry32): bentuk ombak tidak beraturan tetapi selalu sama di setiap muat. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Puncak dan lembah bergantian, dengan jarak dan tinggi yang diacak, plus riak kecil di antaranya.
 * `count` genap agar puncak/lembah tetap bergantian saat periode berulang.
 */
function wavePoints(seed: number, count: number, base: number, amp: number): Point[] {
  const random = seeded(seed);
  const widths = Array.from({ length: count }, () => 0.5 + random());
  const total = widths.reduce((sum, w) => sum + w, 0);
  const points: Point[] = [];
  let t = 0;
  for (let i = 0; i < count; i++) {
    const direction = i % 2 === 0 ? -1 : 1;
    const height = amp * (0.35 + 0.65 * random());
    const ripple = (random() - 0.5) * amp * 0.3;
    points.push([round(t), round(base + direction * height + ripple)]);
    t += (widths[i] / total) * PERIOD;
  }
  return points;
}

// Tiga lapis: laut jauh (paling pudar, ombak lebar), tengah, dan depan (warna panel).
export const SEA_LAYERS: SeaLayer[] = [
  { name: 'far', points: wavePoints(7, 10, 60, 16) },
  { name: 'mid', points: wavePoints(23, 12, 48, 18) },
  { name: 'front', points: wavePoints(41, 14, 34, 20) },
];

/** Kurva halus (Catmull-Rom → Bezier) melewati semua titik, dua periode, menyambung di ujungnya. */
export function seaPath(layer: SeaLayer, vertical: boolean): string {
  const n = layer.points.length;
  const at = (k: number): Point => {
    const cycle = Math.floor(k / n);
    const [t, x] = layer.points[((k % n) + n) % n];
    return [t + cycle * PERIOD, x];
  };
  const pt = (t: number, x: number) => (vertical ? `${round(x)} ${round(t)}` : `${round(t)} ${round(x)}`);
  const parts: string[] = [];
  for (let k = 0; k < 2 * n; k++) {
    const [p0, p1, p2, p3] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    const c1: Point = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Point = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    parts.push(`C${pt(...c1)} ${pt(...c2)} ${pt(...p2)}`);
  }
  const first = layer.points[0][1];
  const end = 2 * PERIOD;
  // Tegak: diisi dari tepi kiri (x = 0). Mendatar: diisi dari tepi atas (y = 0).
  return vertical
    ? `M0 0L${round(first)} 0${parts.join('')}L0 ${end}Z`
    : `M0 0L0 ${round(first)}${parts.join('')}L${end} 0Z`;
}

const STORAGE_KEY = 'sb9-ombak';

/** Pilihan "ombak diam" disimpan (localStorage dengan try/catch, sama seperti tema). */
export function useSeaMotion() {
  const [paused, setPaused] = useState(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === 'diam';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setPaused((was) => {
      const next = !was;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? 'diam' : 'gerak');
      } catch {
        // localStorage diblokir: pilihan hanya berlaku sampai halaman ditutup.
      }
      return next;
    });
  return { paused, toggle };
}

/**
 * WCAG 2.2.2: gerak yang berjalan terus lebih dari 5 detik harus bisa dihentikan.
 * Disembunyikan bila perangkat sudah meminta gerak dikurangi (ombak memang diam).
 */
export function SeaPauseButton({ motion }: { motion: ReturnType<typeof useSeaMotion> }) {
  return (
    <button
      type="button"
      onClick={motion.toggle}
      aria-label="Hentikan gerak ombak"
      aria-pressed={motion.paused}
      title={motion.paused ? 'Gerakkan ombak lagi' : 'Hentikan gerak ombak'}
      className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-lg border-2 border-current transition-shadow hover:ring-2 hover:ring-current motion-reduce:hidden"
    >
      <Icon name={motion.paused ? 'play' : 'pause'} />
    </button>
  );
}

/** Ombak laut tiga lapis yang mengalir pelan dan maju-mundur seperti air pasang (gaya di index.css). */
export function SeaWave({ vertical = false, paused = false, className = '' }: { vertical?: boolean; paused?: boolean; className?: string }) {
  return (
    <div
      data-sea=""
      data-axis={vertical ? 'y' : 'x'}
      data-paused={String(paused)}
      aria-hidden="true"
      className={`sea relative overflow-hidden ${vertical ? 'h-full w-full' : 'w-full'} ${className}`}
    >
      {SEA_LAYERS.map((layer) => (
        <div key={layer.name} className={`sea-breathe sea-${layer.name} absolute inset-0`}>
          <svg
            focusable="false"
            viewBox={vertical ? `0 0 80 ${2 * PERIOD}` : `0 0 ${2 * PERIOD} 80`}
            preserveAspectRatio="none"
            className={`sea-flow absolute left-0 top-0 ${vertical ? 'h-[200%] w-full' : 'h-full w-[200%]'}`}
          >
            <path
              d={seaPath(layer, vertical)}
              className={layer.name === 'front' ? 'fill-current' : 'fill-primary'}
              opacity={layer.name === 'far' ? 0.22 : layer.name === 'mid' ? 0.4 : 1}
            />
          </svg>
        </div>
      ))}
    </div>
  );
}

/** Gelombang tipis satu lapis untuk tepi bawah header. */
export function Wave({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1200 24"
      preserveAspectRatio="none"
      className={`block w-full ${className}`}
      fill="currentColor"
    >
      <path d="M0 0H1200V10C1125 22 1050 22 975 13C900 4 825 4 750 13C675 22 600 22 525 13C450 4 375 4 300 13C225 22 150 22 75 13C45 9 20 8 0 10Z" />
    </svg>
  );
}
