// D-55: motif gelombang dari logo sekolah (lumba-lumba di atas ombak). Diulang di tepi header, panel
// sekolah di halaman Masuk, dan tanda kecil di bawah judul halaman. Hiasan saja, jadi disembunyikan
// dari pembaca layar. Warna mengikuti `currentColor` (token).

/** Ruas kurva [c1x, c1y, c2x, c2y, x, y] untuk gelombang tegak; versi mendatar = koordinat ditukar. */
type Segment = readonly [number, number, number, number, number, number];

// Ombak laut: tinggi tiap ombak dan jaraknya sengaja tidak sama agar tidak terlihat seperti pola mesin.
const FRONT: { start: number; segments: Segment[] } = {
  start: 40,
  segments: [
    [70, 60, 70, 130, 38, 190],
    [12, 240, 14, 300, 44, 350],
    [74, 400, 72, 480, 36, 540],
    [8, 590, 12, 650, 46, 700],
    [76, 750, 70, 830, 34, 890],
    [10, 935, 16, 1000, 48, 1050],
    [72, 1090, 66, 1160, 40, 1200],
  ],
};

// Lapisan belakang (lebih pudar) bergeser fase, memberi kesan ombak berlapis dan kedalaman laut.
const BACK: { start: number; segments: Segment[] } = {
  start: 58,
  segments: [
    [30, 50, 28, 120, 60, 180],
    [80, 220, 78, 300, 50, 360],
    [24, 420, 28, 490, 62, 550],
    [80, 590, 78, 660, 52, 720],
    [26, 780, 30, 850, 64, 910],
    [80, 950, 76, 1030, 50, 1090],
    [34, 1130, 40, 1170, 56, 1200],
  ],
};

function seaPath({ start, segments }: typeof FRONT, vertical: boolean): string {
  const pt = (x: number, y: number) => (vertical ? `${x} ${y}` : `${y} ${x}`);
  const curves = segments.map(([a, b, c, d, x, y]) => `C${pt(a, b)} ${pt(c, d)} ${pt(x, y)}`).join(' ');
  // Tegak: isi dari tepi kiri (x = 0). Mendatar: isi dari tepi atas (y = 0).
  return vertical ? `M0 0H${start}${curves}H0Z` : `M0 0V${start}${curves}V0Z`;
}

/** Ombak laut dua lapis: tepi kanan panel (tegak) atau tepi bawah pita (mendatar). */
export function SeaWave({ vertical = false, className = '' }: { vertical?: boolean; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={vertical ? '0 0 80 1200' : '0 0 1200 80'}
      preserveAspectRatio="none"
      className={`block ${vertical ? 'h-full' : 'w-full'} ${className}`}
      fill="currentColor"
    >
      {/* Lapisan belakang memakai biru primary (lebih terang di mode gelap) agar tetap terlihat. */}
      <path d={seaPath(BACK, vertical)} className="fill-primary" opacity="0.35" />
      <path d={seaPath(FRONT, vertical)} />
    </svg>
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
