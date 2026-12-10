// F-03 (SB9-F-08, SB9-C-01): status login seluruh aplikasi.
// - Sesi tersimpan langsung dipakai (cepat, tetap jalan tanpa internet), lalu diperiksa ulang ke
//   API-02 /auth/me; bila server menolak (401), pengguna dikeluarkan dengan pemberitahuan.
// - Keluar otomatis saat masa berlaku token habis.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, apiDownload, apiRequest, type DownloadedFile, type RequestOptions } from './api';
import { clearSession, loadSession, saveSession, type AuthUser, type StoredSession } from './session';

interface LoginResponse {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  user: AuthUser;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  /** Pemberitahuan untuk S01, mis. "Sesi berakhir, silakan masuk lagi". */
  notice: string | null;
  login(username: string, password: string): Promise<AuthUser>;
  logout(notice?: string): void;
  /** apiRequest dengan token; 401 → keluar otomatis. */
  request<T>(path: string, options?: Omit<RequestOptions, 'token'>): Promise<T>;
  /** F-13: apiDownload (berkas, mis. PDF kartu QR) dengan token; 401 → keluar otomatis. */
  download(path: string): Promise<DownloadedFile>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const SESSION_ENDED = 'Sesi berakhir, silakan masuk lagi';
// setTimeout maksimal ±24,8 hari
const MAX_TIMEOUT = 2_147_483_647;

const withoutPrefix = (message: string) => message.replace(/^Gagal:\s*/, '');

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(() => loadSession());
  const [notice, setNotice] = useState<string | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const verifiedToken = useRef<string | null>(null);

  const logout = useCallback((message?: string) => {
    clearSession();
    setSession(null);
    setNotice(message ?? null);
  }, []);

  const request = useCallback(
    async <T,>(path: string, options: Omit<RequestOptions, 'token'> = {}): Promise<T> => {
      try {
        return await apiRequest<T>(path, { ...options, token: sessionRef.current?.token });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) logout(withoutPrefix(error.message));
        throw error;
      }
    },
    [logout],
  );

  const download = useCallback(
    async (path: string): Promise<DownloadedFile> => {
      try {
        return await apiDownload(path, { token: sessionRef.current?.token, timeoutMs: 60_000 });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) logout(withoutPrefix(error.message));
        throw error;
      }
    },
    [logout],
  );

  const login = useCallback(async (username: string, password: string) => {
    const result = await apiRequest<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    const next: StoredSession = {
      token: result.access_token,
      expiresAt: Date.now() + result.expires_in * 1000,
      user: result.user,
    };
    verifiedToken.current = next.token; // baru dari server, tidak perlu diperiksa ulang
    saveSession(next);
    setSession(next);
    setNotice(null);
    return result.user;
  }, []);

  // Periksa ulang sesi tersimpan sekali saat aplikasi dibuka.
  const token = session?.token ?? null;
  useEffect(() => {
    if (!token || verifiedToken.current === token) return;
    verifiedToken.current = token;
    let cancelled = false;
    apiRequest<AuthUser>('/auth/me', { token })
      .then((user) => {
        if (cancelled || sessionRef.current?.token !== token) return;
        const next = { ...sessionRef.current, user };
        saveSession(next);
        setSession(next);
      })
      .catch((error: unknown) => {
        if (cancelled || sessionRef.current?.token !== token) return;
        // Tanpa internet: tetap pakai sesi tersimpan. Ditolak server: keluar.
        if (error instanceof ApiError && error.status === 401) logout(withoutPrefix(error.message));
      });
    return () => {
      cancelled = true;
    };
  }, [token, logout]);

  // Keluar otomatis saat token habis.
  const expiresAt = session?.expiresAt;
  useEffect(() => {
    if (expiresAt === undefined) return;
    const timer = setTimeout(() => logout(SESSION_ENDED), Math.min(Math.max(expiresAt - Date.now(), 0), MAX_TIMEOUT));
    return () => clearTimeout(timer);
  }, [expiresAt, logout]);

  const value = useMemo<AuthContextValue>(
    () => ({ user: session?.user ?? null, token, notice, login, logout, request, download }),
    [session, token, notice, login, logout, request, download],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth harus dipakai di dalam <AuthProvider>');
  return value;
}
