// F-03: sesi login disimpan di perangkat agar tetap masuk setelah aplikasi ditutup
// (localStorage dengan try/catch, AGENTS.md 5). Lihat docs/decisions.md D-28.
import type { Role } from '../layout/navigation';

export const AUTH_STORAGE_KEY = 'sb9-auth';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  role: Role;
  nip: string | null;
}

export interface StoredSession {
  token: string;
  /** Waktu habis (epoch ms). */
  expiresAt: number;
  user: AuthUser;
}

const ROLES: readonly string[] = ['admin', 'kepsek', 'guru', 'karyawan'];

function isSession(value: unknown): value is StoredSession {
  const v = value as StoredSession | null;
  return (
    !!v &&
    typeof v.token === 'string' &&
    typeof v.expiresAt === 'number' &&
    !!v.user &&
    typeof v.user.id === 'number' &&
    typeof v.user.username === 'string' &&
    ROLES.includes(v.user.role)
  );
}

export function loadSession(now = Date.now()): StoredSession | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
  } catch {
    return null; // localStorage diblokir
  }
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isSession(parsed) && parsed.expiresAt > now) return parsed;
  } catch {
    // isi rusak: dibuang di bawah
  }
  clearSession();
  return null;
}

export function saveSession(session: StoredSession): void {
  try {
    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // tidak bisa disimpan: sesi hanya berlaku sampai halaman ditutup
  }
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // abaikan
  }
}
