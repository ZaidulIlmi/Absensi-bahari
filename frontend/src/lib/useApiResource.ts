// Memuat data GET dari API untuk layar data master (F-05, F-06). Jawaban lama yang datang
// terlambat (setelah filter/halaman berganti) diabaikan agar tabel tidak menampilkan data basi.
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';

export interface ApiResource<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

/** GET `path` setiap kali `path` atau `reloadKey` berubah. `path = null` berarti belum memuat. */
export function useApiResource<T>(path: string | null, reloadKey = 0, fallbackError = 'Gagal: Data tidak bisa dimuat') {
  const { request } = useAuth();
  const [state, setState] = useState<ApiResource<T>>({ data: null, loading: path !== null, error: null });
  const latest = useRef(0);

  useEffect(() => {
    if (path === null) return;
    const id = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    request<T>(path)
      .then((data) => {
        if (id === latest.current) setState({ data, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (id !== latest.current) return;
        const message = err instanceof ApiError ? err.message : fallbackError;
        setState((s) => ({ ...s, loading: false, error: message }));
      });
  }, [path, reloadKey, request, fallbackError]);

  return state;
}
