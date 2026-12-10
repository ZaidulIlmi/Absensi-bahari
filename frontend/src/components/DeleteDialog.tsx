// Konfirmasi hapus data master (F-05 guru, F-06 kelas dan siswa). Tampil di dalam halaman
// (bukan modal), garis merah, role="alertdialog". Bila server menolak (mis. sudah punya riwayat),
// pesan merahnya ditampilkan dan, bila ada, tombol pengganti seperti "Nonaktifkan saja".
// SDBM-UI-03: pesan gagal = merah + ikon + teks. Pink tidak dipakai untuk hapus.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../auth/api';
import { Button } from './Button';
import { Icon } from './icons';
import { StatusMessage } from './StatusMessage';

export interface DeleteFallback {
  /** Kode error server yang memunculkan tombol ini. */
  codes: ReadonlySet<string>;
  label: string;
  run: () => Promise<string>;
}

interface DeleteDialogProps {
  title: string;
  description: ReactNode;
  /** Menghapus; mengembalikan pesan berhasil. */
  onConfirm: () => Promise<string>;
  fallback?: DeleteFallback;
  onDone: (message: string) => void;
  onCancel: () => void;
}

export function DeleteDialog({ title, description, onConfirm, fallback, onDone, onCancel }: DeleteDialogProps) {
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();

  useEffect(() => {
    heading.current?.focus();
  }, []);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      onDone(await action());
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'unknown', 'Gagal: Data tidak bisa dihapus'));
      setBusy(false);
    }
  }

  const offerFallback = error && fallback && fallback.codes.has(error.code);

  return (
    <div
      role="alertdialog"
      aria-labelledby={`${id}-judul`}
      aria-describedby={`${id}-isi`}
      className="flex flex-col gap-4 rounded-xl border-2 border-danger bg-surface p-4"
    >
      <h2 id={`${id}-judul`} ref={heading} tabIndex={-1} className="text-xl font-bold">
        {title}
      </h2>
      <p id={`${id}-isi`}>{description}</p>
      {error && <StatusMessage variant="danger">{error.message}</StatusMessage>}
      <div className="flex flex-wrap gap-3">
        {offerFallback ? (
          <Button onClick={() => run(fallback.run)} disabled={busy}>
            {fallback.label}
          </Button>
        ) : (
          <Button variant="danger" onClick={() => run(onConfirm)} disabled={busy || Boolean(error)}>
            <Icon name="danger" className="h-5 w-5" />
            Ya, hapus
          </Button>
        )}
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Batal
        </Button>
      </div>
    </div>
  );
}
