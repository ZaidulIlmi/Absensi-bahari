// F-04 (SB9-NF-07): rincian log audit dibuat mudah dibaca dalam bahasa Indonesia.

const KEY_LABELS: Record<string, string> = {
  username: 'Username dicoba',
  reason: 'Alasan',
  scope: 'Jenis kunci',
  attempts: 'Penolakan ke',
  ip: 'IP',
  user_agent: 'Perangkat',
  teks: 'Catatan',
  nip: 'NBM',
};

const REASON_LABELS: Record<string, string> = {
  unknown_user: 'username/NBM tidak terdaftar',
  wrong_password: 'kata sandi salah',
  inactive: 'akun nonaktif',
};

// D-57: `login_blocked` bisa berasal dari kunci per akun atau kunci per alamat IP.
const SCOPE_LABELS: Record<string, string> = {
  account: 'akun ini (IP + username)',
  ip: 'seluruh jaringan (alamat IP)',
};

// Urutan tampil: kunci yang dikenal dulu, lalu sisanya sesuai urutan dari server.
const ORDER = ['username', 'reason', 'scope', 'attempts', 'teks', 'ip', 'user_agent'];

function valueText(key: string, value: unknown): string {
  if (key === 'reason' && typeof value === 'string') return REASON_LABELS[value] ?? value;
  if (key === 'scope' && typeof value === 'string') return SCOPE_LABELS[value] ?? value;
  if (typeof value === 'boolean') return value ? 'ya' : 'tidak';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** Daftar [label, nilai]; nilai kosong dilewati. */
export function describeDetail(detail: Record<string, unknown> | null): [string, string][] {
  if (!detail) return [];
  const keys = Object.keys(detail).sort((a, b) => {
    const ia = ORDER.indexOf(a);
    const ib = ORDER.indexOf(b);
    return (ia === -1 ? ORDER.length : ia) - (ib === -1 ? ORDER.length : ib);
  });
  return keys
    .filter((key) => detail[key] !== null && detail[key] !== undefined && detail[key] !== '')
    .map((key) => [KEY_LABELS[key] ?? key, valueText(key, detail[key])]);
}

/** Aksi gagal/diblokir ditandai merah + ikon (SDBM-UI-03). */
export function isFailureAction(action: string): boolean {
  return /_(failed|blocked)$/.test(action);
}
