// Navigasi per peran (BUILD_PLAN bagian A). Hak akses sebenarnya tetap dicek di server (AGENTS.md 6.5);
// menu ini hanya menyembunyikan halaman yang tidak relevan. Tabel 3.7 C300 dicocokkan ulang di F-03.

export type Role = 'admin' | 'kepsek' | 'guru';

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin TU',
  kepsek: 'Kepala Sekolah',
  guru: 'Guru',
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
  wajah: { to: '/guru/wajah', label: 'Rekam Wajah', feature: 'F-09' },
} satisfies Record<string, NavItem>;

const BY_ROLE: Record<Role, NavItem[]> = {
  admin: [ITEMS.dashboard, ITEMS.dataMaster, ITEMS.kartuQr, ITEMS.laporan, ITEMS.logAudit, ITEMS.pengaturan],
  kepsek: [ITEMS.dashboard, ITEMS.laporan, ITEMS.logAudit],
  guru: [ITEMS.beranda, ITEMS.absen, ITEMS.pindai, ITEMS.wajah],
};

/** Daftar menu untuk satu peran, dalam urutan tampil. */
export function navigationFor(role: Role): NavItem[] {
  return BY_ROLE[role];
}

/** Semua halaman (untuk mendaftarkan rute). */
export const ALL_NAV_ITEMS: NavItem[] = Object.values(ITEMS);
