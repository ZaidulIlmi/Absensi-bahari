// Log Audit (F-04, SB9-NF-07): riwayat aktivitas sistem, hanya baca, 25 baris per halaman (SDBM-UI-05).
// Data dari API-22 GET /api/admin/audit-logs. Peran: Admin TU dan Kepala Sekolah (Tabel 3.7).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { DataTable, MAX_PAGE_SIZE, type Column } from '../components/DataTable';
import { Icon } from '../components/icons';
import { StatusMessage } from '../components/StatusMessage';
import { ROLE_LABELS, type Role } from '../layout/navigation';
import { formatDateTime, timeZoneLabel } from '../lib/format';
import { describeDetail, isFailureAction } from './auditFormat';

interface AuditActor {
  id: number;
  username: string;
  full_name: string;
  role: Role;
}

interface AuditItem {
  id: number;
  created_at: string;
  action: string;
  action_label: string;
  actor: AuditActor | null;
  detail: Record<string, unknown> | null;
}

interface AuditPage {
  items: AuditItem[];
  total: number;
  limit: number;
  offset: number;
  timezone: string;
  actions: { action: string; label: string }[];
}

interface Filters {
  action: string;
  dateFrom: string;
  dateTo: string;
  q: string;
}

const EMPTY_FILTERS: Filters = { action: '', dateFrom: '', dateTo: '', q: '' };
const MAX_DETAIL_VALUE = 60;

const INPUT_CLASS =
  'min-h-touch w-full rounded-lg border-2 border-text-muted bg-background px-3 text-base text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary';

function queryString(filters: Filters, page: number): string {
  const params = new URLSearchParams({ limit: String(MAX_PAGE_SIZE), offset: String((page - 1) * MAX_PAGE_SIZE) });
  if (filters.action) params.set('action', filters.action);
  if (filters.dateFrom) params.set('date_from', filters.dateFrom);
  if (filters.dateTo) params.set('date_to', filters.dateTo);
  if (filters.q.trim()) params.set('q', filters.q.trim());
  return params.toString();
}

function columnsFor(timeZone: string): Column<AuditItem>[] {
  return [
    {
      key: 'created_at',
      header: 'Waktu',
      render: (row) => <span className="whitespace-nowrap">{formatDateTime(row.created_at, timeZone)}</span>,
    },
    {
      key: 'action',
      header: 'Aktivitas',
      render: (row) =>
        isFailureAction(row.action) ? (
          <span className="inline-flex items-center gap-1 font-semibold text-danger">
            <Icon name="danger" className="h-5 w-5 shrink-0" />
            {row.action_label}
          </span>
        ) : (
          <span>{row.action_label}</span>
        ),
    },
    {
      key: 'actor',
      header: 'Pengguna',
      render: (row) =>
        row.actor ? (
          <div className="min-w-32">
            <p className="font-semibold">{row.actor.full_name}</p>
            <p className="text-text-muted">
              {row.actor.username} · {ROLE_LABELS[row.actor.role] ?? row.actor.role}
            </p>
          </div>
        ) : (
          <span className="text-text-muted">Tidak dikenal</span>
        ),
    },
    {
      key: 'detail',
      header: 'Rincian',
      render: (row) => (
        <ul className="min-w-48">
          {describeDetail(row.detail).map(([label, value]) => (
            <li key={label} className="break-words" title={value.length > MAX_DETAIL_VALUE ? value : undefined}>
              <span className="text-text-muted">{label}:</span>{' '}
              {value.length > MAX_DETAIL_VALUE ? `${value.slice(0, MAX_DETAIL_VALUE)}…` : value}
            </li>
          ))}
        </ul>
      ),
    },
  ];
}

export function AuditLogPage() {
  const { request } = useAuth();
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    setLoading(true);
    request<AuditPage>(`/admin/audit-logs?${queryString(applied, page)}`)
      .then((result) => {
        if (id !== latest.current) return;
        setData(result);
        setError(null);
      })
      .catch((err: unknown) => {
        if (id !== latest.current) return;
        setError(err instanceof ApiError ? err.message : 'Gagal: Log audit tidak bisa dimuat');
      })
      .finally(() => {
        if (id === latest.current) setLoading(false);
      });
  }, [applied, page, request]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.dateFrom && draft.dateTo && draft.dateFrom > draft.dateTo) {
      setError('Gagal: Tanggal awal harus sebelum atau sama dengan tanggal akhir');
      return;
    }
    setError(null);
    setPage(1);
    setApplied({ ...draft });
  }

  function reset() {
    setDraft(EMPTY_FILTERS);
    setError(null);
    setPage(1);
    setApplied({ ...EMPTY_FILTERS });
  }

  const set = (key: keyof Filters) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const timeZone = data?.timezone ?? 'Asia/Jakarta';

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Log Audit</h1>
        <p className="text-text-muted">
          Catatan aktivitas sistem (masuk, percobaan gagal, perubahan data). Dibuat otomatis dan tidak bisa diubah
          atau dihapus. Waktu dalam {timeZoneLabel(timeZone)}.
        </p>
      </header>

      <form
        className="grid grid-cols-1 gap-4 rounded-xl border-2 border-primary-soft bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={apply}
        aria-label="Filter log audit"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="filter-aksi" className="font-semibold">
            Jenis aktivitas
          </label>
          <select id="filter-aksi" className={INPUT_CLASS} value={draft.action} onChange={(e) => set('action')(e.target.value)}>
            <option value="">Semua aktivitas</option>
            {(data?.actions ?? []).map((option) => (
              <option key={option.action} value={option.action}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="filter-dari" className="font-semibold">
            Dari tanggal
          </label>
          <input
            id="filter-dari"
            type="date"
            className={INPUT_CLASS}
            value={draft.dateFrom}
            onChange={(e) => set('dateFrom')(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="filter-sampai" className="font-semibold">
            Sampai tanggal
          </label>
          <input
            id="filter-sampai"
            type="date"
            className={INPUT_CLASS}
            value={draft.dateTo}
            onChange={(e) => set('dateTo')(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="filter-cari" className="font-semibold">
            Cari pengguna atau rincian
          </label>
          <input
            id="filter-cari"
            type="search"
            className={INPUT_CLASS}
            maxLength={80}
            value={draft.q}
            onChange={(e) => set('q')(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-4">
          <Button type="submit">Terapkan filter</Button>
          <Button variant="secondary" onClick={reset}>
            Hapus filter
          </Button>
        </div>
      </form>

      {error && <StatusMessage variant="danger">{error}</StatusMessage>}

      <p aria-live="polite" className="sr-only">
        {loading ? 'Memuat log audit…' : ''}
      </p>

      <DataTable
        caption="Catatan aktivitas (terbaru di atas)"
        columns={columnsFor(timeZone)}
        rows={data?.items ?? []}
        rowKey={(row) => row.id}
        emptyText={loading ? 'Memuat…' : 'Belum ada catatan yang cocok dengan filter'}
        serverPagination={{ page, total: data?.total ?? 0, onPageChange: setPage, loading }}
      />
    </div>
  );
}
