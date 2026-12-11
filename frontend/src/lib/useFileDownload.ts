// F-14: unduh berkas laporan (xlsx/pdf) lewat API, simpan ke perangkat, beri pesan hasil (SDBM-UI-03).
import { useState } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { saveFile } from './download';

export interface DownloadState {
  busy: string | null;
  result: { variant: 'success' | 'danger'; text: string } | null;
}

/** `start(key, path, fallbackName)` mengunduh; `busy` = kunci tombol yang sedang berjalan. */
export function useFileDownload() {
  const { download } = useAuth();
  const [state, setState] = useState<DownloadState>({ busy: null, result: null });

  async function start(key: string, path: string, fallbackName: string) {
    setState({ busy: key, result: null });
    try {
      const file = await download(path);
      const name = file.filename ?? fallbackName;
      const url = URL.createObjectURL(file.blob);
      saveFile(url, name);
      // Beri waktu peramban mulai menyimpan sebelum blob dibuang dari memori.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState({ busy: null, result: { variant: 'success', text: `Berhasil: ${name} diunduh` } });
    } catch (err: unknown) {
      const text = err instanceof ApiError ? err.message : 'Gagal: Berkas laporan tidak bisa dibuat';
      setState({ busy: null, result: { variant: 'danger', text } });
    }
  }

  const clear = () => setState((s) => ({ ...s, result: null }));
  return { ...state, start, clear };
}
