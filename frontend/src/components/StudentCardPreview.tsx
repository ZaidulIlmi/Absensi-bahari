// F-13 (SB9-F-04): contoh tampilan kartu presensi siswa di S07, meniru PDF API-14 (D-47):
// header biru bahari + logo, garis pink, badan putih, nama/NIS/badge kelas, QR di kanan.
// Selalu warna cetak (kelas .print-light) di mode terang maupun gelap.
// Kode kartu tidak pernah dikirim ke peramban (D-36), jadi QR di sini hanya gambar contoh.
import { Logo } from './Logo';

interface StudentCardPreviewProps {
  fullName: string;
  nis: string;
  classroom: string;
}

// Pola tetap 21×21 (ukuran QR versi 1) dengan tiga penanda sudut; bukan kode siswa mana pun.
const SIZE = 21;
function isFinder(x: number, y: number): boolean | null {
  for (const [fx, fy] of [
    [0, 0],
    [SIZE - 7, 0],
    [0, SIZE - 7],
  ]) {
    const dx = x - fx;
    const dy = y - fy;
    if (dx >= -1 && dx <= 7 && dy >= -1 && dy <= 7) {
      if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return false;
      const ring = Math.min(dx, dy, 6 - dx, 6 - dy);
      return ring !== 1;
    }
  }
  return null;
}

const MODULES: Array<[number, number]> = [];
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const finder = isFinder(x, y);
    const on = finder ?? ((x * 7 + y * 13 + x * y) % 5 < 2);
    if (on) MODULES.push([x, y]);
  }
}

function SampleQr() {
  return (
    <svg viewBox={`-2 -2 ${SIZE + 4} ${SIZE + 4}`} className="h-full w-full bg-background" aria-hidden="true">
      {MODULES.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} className="fill-text" />
      ))}
    </svg>
  );
}

export function StudentCardPreview({ fullName, nis, classroom }: StudentCardPreviewProps) {
  return (
    <figure aria-label="Contoh kartu" className="flex w-full max-w-md flex-col gap-2">
      <div className="print-light flex aspect-[856/540] w-full flex-col overflow-hidden rounded-xl border-2 border-primary-soft bg-background text-text shadow-md">
        <div className="flex items-center gap-3 bg-primary px-4 py-2 text-on-primary">
          <Logo className="h-11 w-11" />
          <div className="min-w-0 leading-tight">
            <p className="truncate font-bold">SD BAHARI MUHAMMADIYAH 9</p>
            <p className="truncate">KARTU PRESENSI SISWA</p>
          </div>
        </div>
        <div className="h-1.5 bg-accent" />
        <div className="flex min-h-0 flex-1 items-center gap-3 px-4 py-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="line-clamp-2 text-lg font-bold leading-snug">{fullName}</p>
            <p className="text-text-muted">NIS {nis}</p>
            <span className="self-start rounded-full bg-accent-soft px-3 font-bold text-accent">Kelas {classroom}</span>
          </div>
          <div className="aspect-square h-full max-h-32 shrink-0">
            <SampleQr />
          </div>
        </div>
      </div>
      <figcaption className="text-text-muted">Contoh tampilan. Kode QR asli hanya ada di PDF.</figcaption>
    </figure>
  );
}
