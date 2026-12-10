// Impor siswa dari CSV (F-06; SB9-F-06, SB9-D-02) — API-19 POST /api/admin/students/import.
// Kolom: nis, nama, kelas. Baris yang valid disimpan; baris yang gagal ditampilkan dengan nomor
// baris dan alasannya agar Admin TU bisa memperbaiki berkas lalu mengunggah ulang baris itu (D-37).
import { useId, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { DataTable, type Column } from '../components/DataTable';
import { INPUT_CLASS } from '../components/FormField';
import { StatusMessage } from '../components/StatusMessage';
import { MAX_UPLOAD_BYTES, messageOf } from '../lib/forms';

interface ImportFailure {
  line: number;
  nis: string;
  full_name: string;
  kelas: string;
  reason: string;
}

interface ImportResult {
  total_rows: number;
  imported: number;
  failed: ImportFailure[];
}

const FAILURE_COLUMNS: Column<ImportFailure>[] = [
  { key: 'line', header: 'Baris' },
  { key: 'nis', header: 'NIS' },
  { key: 'full_name', header: 'Nama' },
  { key: 'kelas', header: 'Kelas' },
  { key: 'reason', header: 'Alasan', render: (f) => <span className="font-semibold text-danger">{f.reason}</span> },
];

function exampleCsv(className: string): string {
  const text = `nis,nama,kelas\n2024001,Ahmad Fauzi,${className}\n2024002,Bunga Citra,${className}\n`;
  return `data:text/csv;charset=utf-8,${encodeURIComponent(text)}`;
}

interface StudentImportPanelProps {
  exampleClass: string;
  onImported: () => void;
  onClose: () => void;
}

export function StudentImportPanel({ exampleClass, onImported, onClose }: StudentImportPanelProps) {
  const { request } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    if (!file) {
      setError('Gagal: Pilih berkas CSV dulu');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Gagal: Ukuran berkas maksimal 1 MB');
      return;
    }
    setError(null);
    setBusy(true);
    const form = new FormData();
    form.append('file', file);
    try {
      const reply = await request<ImportResult>('/admin/students/import', { method: 'POST', body: form });
      setResult(reply);
      onImported();
    } catch (err) {
      setError(messageOf(err, 'Gagal: Berkas tidak bisa diimpor'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby={`${id}-judul`}
      className="flex flex-col gap-4 rounded-xl border-2 border-primary bg-surface p-4"
    >
      <h2 id={`${id}-judul`} className="text-xl font-bold">
        Impor siswa dari CSV
      </h2>
      <ul className="list-disc space-y-1 pl-6">
        <li>
          Baris pertama berisi judul kolom: <span className="font-semibold">nis, nama, kelas</span>.
        </li>
        <li>Nama kelas harus sama dengan kelas yang sudah ada di tab Kelas (huruf besar/kecil boleh beda).</li>
        <li>Dari Excel: File → Simpan Sebagai → CSV. Pemisah koma atau titik koma sama-sama bisa.</li>
        <li>Baris yang gagal dilaporkan di bawah; baris lain tetap disimpan. Maksimal 1 MB.</li>
      </ul>
      <a
        href={exampleCsv(exampleClass)}
        download="contoh-impor-siswa.csv"
        className="inline-flex min-h-touch items-center self-start font-semibold text-primary underline"
      >
        Unduh contoh CSV
      </a>

      <form noValidate onSubmit={upload} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-berkas`} className="font-semibold">
            Berkas CSV
          </label>
          <input
            id={`${id}-berkas`}
            type="file"
            accept=".csv,text/csv"
            className={`${INPUT_CLASS} py-2`}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError(null);
            }}
          />
        </div>
        {error && <StatusMessage variant="danger">{error}</StatusMessage>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy}>
            {busy ? 'Mengunggah…' : 'Unggah dan impor'}
          </Button>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Tutup
          </Button>
        </div>
      </form>

      {result &&
        (result.imported > 0 ? (
          <StatusMessage variant="success">
            {`Berhasil: ${result.imported} dari ${result.total_rows} baris diimpor`}
          </StatusMessage>
        ) : (
          <StatusMessage variant="danger">{`Gagal: 0 dari ${result.total_rows} baris diimpor`}</StatusMessage>
        ))}
      {result && result.failed.length > 0 && (
        <>
          <StatusMessage variant="warning">
            {`${result.failed.length} baris gagal diimpor. Perbaiki baris di bawah, lalu unggah ulang baris itu saja.`}
          </StatusMessage>
          <DataTable
            caption="Baris yang gagal diimpor"
            columns={FAILURE_COLUMNS}
            rows={result.failed}
            rowKey={(f) => f.line}
          />
        </>
      )}
    </section>
  );
}
