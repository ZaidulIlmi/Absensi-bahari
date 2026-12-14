// F-16: tipe dan alamat peringkat datang paling awal (API-45/46, docs/backend/api.md; SB9-F-10
// sementara, SB9-F-05, D-50). Datang awal = absen paling lambat batas terlambat; seri → rata-rata
// jam datang paling pagi; nomor sama bila masih seri.
import { darkTokens, lightTokens } from '../theme/tokens';
import { percentText, type ExportFormat } from './reports';

// Sama dengan `Theme` di ThemeProvider.tsx; tidak diimpor karena berkas ini juga dibaca fixture e2e
// (tsconfig e2e tanpa JSX).
type Theme = 'light' | 'dark';

// D-60: guru (termasuk Kepala Sekolah) dan karyawan diperingkat terpisah.
export type EarlyType = 'teacher' | 'employee' | 'student';
export type EarlyPeriod = 'week' | 'month' | 'semester';

export interface EarlyItem {
  rank: number | null;
  id: number;
  full_name: string;
  code: string; // NBM guru/karyawan (kolom nip) / NIS siswa
  classroom_name: string | null;
  early_days: number;
  present_days: number;
  early_percent: number | null;
  average_arrival: string | null;
}

export interface EarlyReport {
  type: EarlyType;
  period: EarlyPeriod;
  date_from: string;
  date_to: string;
  timezone: string;
  late_after: string;
  classroom: { id: number; name: string } | null;
  has_data: boolean;
  message: string | null;
  total_ranked: number;
  items: EarlyItem[];
  me: EarlyItem | null;
}

export interface EarlyFilters {
  type: EarlyType;
  period?: EarlyPeriod;
  month?: string;
  classroomId?: string;
  limit?: number;
}

export const EARLY_TYPE_LABELS: Record<EarlyType, string> = { teacher: 'Guru', employee: 'Karyawan', student: 'Siswa' };
/** Kata benda kecil untuk judul dan keterangan: "guru", "karyawan", "siswa". */
export const EARLY_TYPE_NOUNS: Record<EarlyType, string> = { teacher: 'guru', employee: 'karyawan', student: 'siswa' };
export const EARLY_PERIOD_LABELS: Record<EarlyPeriod, string> = {
  week: 'Mingguan',
  month: 'Bulanan',
  semester: 'Semester',
};

/** Keterangan wajib di layar siswa (BUILD_PLAN F-16): jam = jam guru memindai, bukan jam tiba. */
export const SCAN_NOTE = 'Jam siswa = jam guru memindai kartu di kelas, bukan jam siswa tiba di sekolah.';
export const NO_EARLY = 'Belum ada yang datang awal pada periode ini.';

function query(params: [string, string | number | undefined][]): string {
  const search = new URLSearchParams();
  for (const [key, value] of params) if (value !== undefined && value !== '') search.set(key, String(value));
  return search.toString();
}

/** API-45. Isian kosong tidak dikirim, sehingga server memakai bawaan (bulan berjalan). */
export function earlyPath(f: EarlyFilters): string {
  return `/reports/early-arrivals?${query([
    ['type', f.type],
    ['period', f.period],
    ['month', f.month],
    ['classroom_id', f.classroomId],
    ['limit', f.limit],
  ])}`;
}

/** API-46: semua yang diperingkat (tanpa limit). */
export function earlyExportPath(format: ExportFormat, f: EarlyFilters): string {
  return `/reports/early-arrivals/export?${query([
    ['type', f.type],
    ['format', format],
    ['period', f.period],
    ['month', f.month],
    ['classroom_id', f.classroomId],
  ])}`;
}

/** "2/2 hari datang awal (100,0%) · rata-rata 06.40". */
export function earlySummary(item: EarlyItem): string {
  const average = item.average_arrival ? ` · rata-rata ${item.average_arrival}` : '';
  return `${item.early_days}/${item.present_days} hari datang awal (${percentText(item.early_percent)})${average}`;
}

/** Posisi sendiri di S02 (Guru/Karyawan hanya melihat dirinya, D-50, D-60). */
export function myPositionText(me: EarlyItem, totalRanked: number, noun = 'guru'): string {
  if (me.rank !== null) return `Peringkat ${me.rank} dari ${totalRanked} ${noun}`;
  if (me.present_days === 0) return 'Belum ada absen masuk pada periode ini';
  return 'Belum masuk peringkat: belum pernah datang paling lambat batas terlambat';
}

/** Warna grafik batang dari token mode aktif: batang = primary, 3 teratas = accent (penanda). */
export function earlyColors(theme: Theme) {
  const tokens = theme === 'dark' ? darkTokens : lightTokens;
  return { bar: tokens.primary, top: tokens.accent, grid: tokens['primary-soft'], text: tokens['text-muted'], surface: tokens.surface, label: tokens.text };
}
