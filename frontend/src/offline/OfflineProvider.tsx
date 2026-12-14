// Status absen tanpa internet untuk seluruh aplikasi (F-11; SB9-F-01, SB9-F-02, SB9-NF-05, D-45):
// saat online (dan untuk guru) antrean dikirim dulu (API-30), lalu paket offline diperbarui bila
// perlu (API-31) dan model diunduh ke cache. Juga dipanggil ulang saat koneksi kembali dan tiap menit
// selama masih ada antrean. "Keluar" menghapus data offline dari HP.
// F-12: antrean pindai kartu siswa ikut dikirim pada saat yang sama.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { clearOfflineData, offlineDb } from './db';
import { ensureModels, loadPack, packNeedsRefresh, savePack, type PackResponse, type StoredPack } from './pack';
import { syncScans } from '../scan/scanQueue';
import { syncQueue, type SyncNotice } from './queue';
import { OFFLINE_UNSUPPORTED_MESSAGE, supportsOfflineFace } from './support';

export type PackStatus = 'idle' | 'preparing' | 'ready' | 'unavailable' | 'error';

export interface OfflineState {
  pack: StoredPack | null;
  status: PackStatus;
  message: string | null;
  pending: number;
  notices: SyncNotice[];
  /** Muat ulang dari IndexedDB (mis. setelah absen offline masuk antrean). */
  reload: () => Promise<void>;
  /** Kirim antrean sekarang bila online. */
  sync: () => Promise<void>;
  /** Hapus data offline lalu keluar (setelah mencoba mengirim antrean). */
  signOut: () => Promise<void>;
}

const noop = async () => undefined;
const OfflineContext = createContext<OfflineState>({
  pack: null,
  status: 'idle',
  message: null,
  pending: 0,
  notices: [],
  reload: noop,
  sync: noop,
  signOut: noop,
});

export const useOffline = () => useContext(OfflineContext);

const SYNC_EVERY_MS = 60_000;
const NOTICE_COUNT = 5;

export function OfflineProvider({ children }: { children: ReactNode }) {
  const { user, request, logout } = useAuth();
  const [pack, setPack] = useState<StoredPack | null>(null);
  const [status, setStatus] = useState<PackStatus>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [notices, setNotices] = useState<SyncNotice[]>([]);
  const busy = useRef(false);
  // Guru, Kepala Sekolah, dan Karyawan (D-58) sama-sama absen masuk (dan bisa tanpa internet).
  const isGuru = user?.role === 'guru' || user?.role === 'kepsek' || user?.role === 'karyawan';

  const reload = useCallback(async () => {
    try {
      const stored = await loadPack();
      setPack(stored);
      setPending(await offlineDb.queue.count());
      setNotices(await offlineDb.notices.orderBy('at').reverse().limit(NOTICE_COUNT).toArray());
      if (stored) setStatus((s) => (s === 'idle' ? 'ready' : s));
    } catch {
      // Peramban tanpa IndexedDB (mis. mode privat tertentu): absen tanpa internet tidak tersedia.
      setPack(null);
    }
  }, []);

  const sync = useCallback(async () => {
    if (!isGuru || !navigator.onLine) return;
    await syncQueue(request).catch(() => undefined);
    await syncScans(request).catch(() => undefined); // F-12: pindaian kartu siswa yang tertunda
    await reload();
  }, [isGuru, request, reload]);

  const refresh = useCallback(async () => {
    if (!isGuru || !user || !navigator.onLine || busy.current) return;
    busy.current = true;
    try {
      let stored = await loadPack();
      if (stored && stored.userId !== user.id) {
        await clearOfflineData(); // HP dipakai akun lain: data guru sebelumnya dihapus
        stored = null;
      }
      await syncQueue(request).catch(() => undefined);
      await syncScans(request).catch(() => undefined); // F-12
      // F-19 (SB9-NF-15, D-53): tanpa WebAssembly SIMD model wajah tidak bisa jalan di HP; paket
      // (embedding terenkripsi + ±41 MB model) tidak perlu diunduh.
      if (!supportsOfflineFace()) {
        setStatus('unavailable');
        setMessage(OFFLINE_UNSUPPORTED_MESSAGE);
        return;
      }
      if (packNeedsRefresh(stored, new Date())) {
        setStatus('preparing');
        setMessage(null);
        stored = await savePack(await request<PackResponse>('/teacher/offline-pack'), user.id);
      }
      if (stored) {
        setStatus('preparing');
        await ensureModels(stored.models);
        setStatus('ready');
        // Panaskan mesin wajah selagi online: kode, wasm, dan model sudah di memori saat internet putus.
        if (import.meta.env.MODE !== 'test') {
          const ready = stored;
          void import('./browser').then((m) => m.loadFaceEngine(ready)).catch(() => undefined);
        }
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'face_not_enrolled') {
        setStatus('unavailable');
        setMessage('Rekam wajah dulu agar bisa absen tanpa internet.');
      } else if (!(error instanceof ApiError && error.status === 0)) {
        setStatus('error');
        setMessage('Gagal: Data absen tanpa internet belum bisa disiapkan. Coba lagi nanti.');
      }
    } finally {
      busy.current = false;
      await reload();
    }
  }, [isGuru, user, request, reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!isGuru) return;
    void refresh();
    const onOnline = () => void refresh();
    window.addEventListener('online', onOnline);
    const timer = setInterval(() => void sync(), SYNC_EVERY_MS);
    return () => {
      window.removeEventListener('online', onOnline);
      clearInterval(timer);
    };
  }, [isGuru, refresh, sync]);

  const signOut = useCallback(async () => {
    try {
      if (navigator.onLine && (await offlineDb.queue.count()) > 0) await syncQueue(request).catch(() => undefined);
      if (navigator.onLine && (await offlineDb.scanQueue.count()) > 0) await syncScans(request).catch(() => undefined);
      await clearOfflineData();
    } catch {
      // Penyimpanan tidak tersedia: tetap keluar.
    }
    setPack(null);
    setStatus('idle');
    setPending(0);
    setNotices([]);
    logout();
  }, [request, logout]);

  const value = useMemo(
    () => ({ pack, status, message, pending, notices, reload, sync, signOut }),
    [pack, status, message, pending, notices, reload, sync, signOut],
  );
  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}
