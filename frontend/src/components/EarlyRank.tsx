// F-16 (SB9-F-10 sementara, SDBM-UI-03): badge peringkat pink dan daftar singkat peringkat datang
// paling awal untuk S05 (5 teratas) dan S02 (kelas wali). Pink hanya penanda, bukan pesan gagal.
import { earlySummary, type EarlyItem } from '../lib/earlyArrivals';

/** Badge nomor peringkat (token accent). Peringkat 1–3 diberi garis tepi agar lebih menonjol. */
export function RankBadge({ rank }: { rank: number | null }) {
  const top = rank !== null && rank <= 3;
  return (
    <span
      aria-label={rank === null ? 'Belum diperingkat' : `Peringkat ${rank}`}
      className={`inline-flex h-10 min-w-10 shrink-0 items-center justify-center rounded-full border-2 bg-accent-soft px-2 font-bold text-accent ${
        top ? 'border-accent' : 'border-transparent'
      }`}
    >
      {rank ?? '-'}
    </span>
  );
}

/** Daftar bernomor: badge, nama, (kelas), hari datang awal, persen, rata-rata jam. */
export function EarlyRankList({ label, items, showClass = false }: { label: string; items: EarlyItem[]; showClass?: boolean }) {
  return (
    <ol aria-label={label} className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-3 rounded-lg border-2 border-primary-soft bg-background p-2">
          <RankBadge rank={item.rank} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold">{item.full_name}</span>
            <span className="text-text-muted">
              {showClass && item.classroom_name ? `Kelas ${item.classroom_name} · ` : ''}
              {earlySummary(item)}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
