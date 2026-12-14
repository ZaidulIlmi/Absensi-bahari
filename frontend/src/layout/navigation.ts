// Navigasi per peran. F-03: disesuaikan dengan Tabel 3.7 C300 (docs/decisions.md D-14, D-27).
// Menu dan penjaga rute di frontend hanya untuk kenyamanan; hak akses sebenarnya dicek di server
// (AGENTS.md 6.5, backend/app/core/permissions.py).

export type Role = 'admin' | 'kepsek' | 'guru' | 'karyawan';

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin TU',
  kepsek: 'Kepala Sekolah',
  guru: 'Guru',
  karyawan: 'Karyawan',
};

export interface NavItem {
  to: string;
  label: string;
  /** Kode layar C300, bila ada. */
  screen?: string;
  /** Fitur BUILD_PLAN yang membangun halaman ini. */
  feature: string;
}

const ITEMS = {
  dashboard: { to: '/dashboard', label: 'Dashboard', screen: 'S05', feature: 'F-15' },
  dataMaster: { to: '/data-master', label: 'Data Master', screen: 'S06', feature: 'F-05, F-06' },
  kartuQr: { to: '/kartu-qr', label: 'Kartu QR', screen: 'S07', feature: 'F-13' },
  laporan: { to: '/laporan', label: 'Laporan', screen: 'S08', feature: 'F-14' },
  logAudit: { to: '/log-audit', label: 'Log Audit', feature: 'F-04' },
  pengaturan: { to: '/pengaturan', label: 'Pengaturan', feature: 'F-07' },
  beranda: { to: '/guru', label: 'Beranda', screen: 'S02', feature: 'F-10' },
  absen: { to: '/guru/absen', label: 'Absen Masuk', screen: 'S03', feature: 'F-10' },
  pindai: { to: '/guru/pindai', label: 'Pindai Kartu', screen: 'S04', feature: 'F-12' },
  riwayat: { to: '/guru/riwayat', label: 'Riwayat Saya', feature: 'F-10' },
  rekapKelas: { to: '/guru/rekap', label: 'Rekap Kelas', feature: 'F-14' },
  wajah: { to: '/guru/wajah', label: 'Rekam Wajah', feature: 'F-09' },
  akun: { to: '/akun', label: 'Akun Saya', feature: 'F-03' },
} satisfies Record<string, NavItem>;

const BY_ROLE: Record<Role, NavItem[]> = {
  admin: [
    ITEMS.dashboard,
    ITEMS.dataMaster,
    ITEMS.kartuQr,
    ITEMS.laporan,
    ITEMS.logAudit,
    ITEMS.pengaturan,
    ITEMS.akun,
  ],
  // Tabel 3.7: kepala sekolah melihat (R) data master dan pengaturan, tanpa mengubah.
  // Kepala Sekolah juga absen masuk seperti guru (akun dengan NIP dibuat Admin TU).
  kepsek: [
    ITEMS.dashboard,
    ITEMS.absen,
    ITEMS.dataMaster,
    ITEMS.laporan,
    ITEMS.logAudit,
    ITEMS.pengaturan,
    ITEMS.riwayat,
    ITEMS.wajah,
    ITEMS.akun,
  ],
  // Tabel 3.7: guru melihat riwayat pribadi dan rekap kelas walinya.
  guru: [
    ITEMS.beranda,
    ITEMS.absen,
    ITEMS.pindai,
    ITEMS.riwayat,
    ITEMS.rekapKelas,
    ITEMS.wajah,
    ITEMS.akun,
  ],
  // D-58: karyawan absen masuk seperti guru, tanpa pindai kartu siswa dan tanpa kelas wali.
  karyawan: [ITEMS.beranda, ITEMS.absen, ITEMS.riwayat, ITEMS.wajah, ITEMS.akun],
};

/** Daftar menu untuk satu peran, dalam urutan tampil. */
export function navigationFor(role: Role): NavItem[] {
  return BY_ROLE[role];
}

/** SB9-F-08: beranda setelah login — menu pertama perannya. */
export function homePathFor(role: Role): string {
  return BY_ROLE[role][0].to;
}

/** SB9-C-01: apakah halaman `path` ada di menu peran ini. */
export function canAccess(role: Role, path: string): boolean {
  return BY_ROLE[role].some((item) => item.to === path);
}

/** Semua halaman (untuk mendaftarkan rute). */
export const ALL_NAV_ITEMS: NavItem[] = Object.values(ITEMS);
