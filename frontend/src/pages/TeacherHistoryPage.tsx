// Riwayat Saya (F-10; SB9-F-05, SDBM-UI-05): absen masuk guru sendiri dari API-28, bawaan 30 hari,
// terbaru dulu, 25 baris per halaman. Hanya absen masuk (tidak ada absen pulang).
import { useState, type FormEvent } from 'react';
import { Button } from '../components/Button';
import { DataTable, type Column } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { StatusMessage } from '../components/StatusMessage';
import { formatLongDate, formatTime } from '../lib/format';
import { STATUS_LABELS, type Attendance } from '../lib/teacher';
import { useApiResource } from '../lib/useApiResource';

interface HistoryItem {
  date: string;
  check_in_at: string;
  status: Attendance['status'];
  distance_m: number | null;
  source: string;
}

interface History {
  date_from: string;
  date_to: string;
  items: HistoryItem[];
}

// Zona sekolah: riwayat memakai WIB bawaan (sama dengan Beranda); API-23 menyediakan zona sekolah.
const TIMEZONE = 'Asia/Jakarta';

const COLUMNS: Column<HistoryItem>[] = [
  { key: 'date', header: 'Tanggal', render: (r) => <span className="whitespace-nowrap">{formatLongDate(r.date)}</span> },
  { key: 'time', header: 'Jam masuk', render: (r) => <span className="whitespace-nowrap">{formatTime(r.check_in_at, TIMEZONE)}</span> },
  {
    key: 'status',
    header: 'Status',
    render: (r) => (
      <span className={`whitespace-nowrap font-semibold ${r.status === 'hadir' ? 'text-success' : 'text-warning'}`}>
        {STATUS_LABELS[r.status]}
      </span>
    ),
  },
  { key: 'distance', header: 'Jarak', render: (r) => (r.distance_m === null ? '–' : `${Math.round(r.distance_m)} m`) },
  { key: 'source', header: 'Cara', render: (r) => (r.source === 'offline' ? 'Tanpa internet' : 'Online') },
];

export function TeacherHistoryPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [path, setPath] = useState('/teacher/attendance/history');
  const history = useApiResource<History>(path, 0, 'Gagal: Riwayat tidak bisa dimuat');

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (from) params.set('date_from', from);
    if (to) params.set('date_to', to);
    const query = params.toString();
    setPath(`/teacher/attendance/history${query ? `?${query}` : ''}`);
  }

  const data = history.data;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Riwayat Saya</h1>
        <p className="text-text-muted">Absen masuk Anda. Bawaan 30 hari terakhir.</p>
      </header>

      <form aria-label="Rentang tanggal" onSubmit={apply} className="flex flex-wrap items-end gap-3">
        <div className="min-w-48">
          <FormField id="riwayat-dari" label="Dari tanggal" type="date" value={from} onChange={setFrom} />
        </div>
        <div className="min-w-48">
          <FormField id="riwayat-sampai" label="Sampai tanggal" type="date" value={to} onChange={setTo} />
        </div>
        <Button type="submit" variant="secondary">
          Tampilkan
        </Button>
      </form>

      {history.error && <StatusMessage variant="danger">{history.error}</StatusMessage>}
      {data && (
        <p className="font-semibold">
          {formatLongDate(data.date_from, false)} – {formatLongDate(data.date_to, false)}
        </p>
      )}

      <DataTable
        caption={`Riwayat absen masuk (${data?.items.length ?? 0} hari)`}
        columns={COLUMNS}
        rows={data?.items ?? []}
        rowKey={(r) => r.date}
        emptyText={history.loading ? 'Memuat…' : 'Belum ada absen pada rentang ini'}
      />
    </div>
  );
}
