// S08 tab "Paling Awal" (F-16; SB9-F-10 sementara, SB9-F-05, SDBM-UI-05): peringkat guru, karyawan (D-60), atau siswa
// yang paling sering datang awal per minggu/bulan/semester (API-45), grafik batang 10 teratas, tabel
// (≤ 25 baris per halaman) dengan badge peringkat pink, dan unduh Excel/PDF (API-46). Aturan: D-50.
import { lazy, Suspense, useEffect, useState } from 'react';
import { formatLongDate, hhmm, timeZoneLabel } from '../lib/format';
import {
  EARLY_PERIOD_LABELS,
  EARLY_TYPE_LABELS,
  EARLY_TYPE_NOUNS,
  earlyExportPath,
  earlyPath,
  SCAN_NOTE,
  type EarlyFilters,
  type EarlyItem,
  type EarlyPeriod,
  type EarlyReport,
  type EarlyType,
} from '../lib/earlyArrivals';
import { percentText, type ExportFormat, type ReportClass } from '../lib/reports';
import { useApiResource } from '../lib/useApiResource';
import { useFileDownload } from '../lib/useFileDownload';
import { DataTable, type Column } from './DataTable';
import { RankBadge } from './EarlyRank';
import { FormField, SelectField } from './FormField';
import { ReportDownloads } from './ReportDownloads';
import { StatusMessage } from './StatusMessage';

const EarlyChart = lazy(() => import('./EarlyChart'));

const LIMIT = 100; // tabel di layar; unduhan memuat semua yang diperingkat
const CHART_TOP = 10;

function columns(type: EarlyType): Column<EarlyItem>[] {
  return [
    { key: 'rank', header: 'Peringkat', render: (r) => <RankBadge rank={r.rank} /> },
    { key: 'full_name', header: 'Nama', render: (r) => <span className="font-semibold">{r.full_name}</span> },
    { key: 'code', header: type === 'student' ? 'NIS' : 'NBM' },
    ...(type === 'student' ? [{ key: 'classroom_name', header: 'Kelas', render: (r: EarlyItem) => r.classroom_name ?? '-' }] : []),
    { key: 'early_days', header: 'Hari datang awal' },
    { key: 'present_days', header: 'Hari hadir' },
    { key: 'early_percent', header: '% datang awal', render: (r) => <span className="font-semibold">{percentText(r.early_percent)}</span> },
    { key: 'average_arrival', header: 'Rata-rata jam datang', render: (r) => r.average_arrival ?? '-' },
  ];
}

export function EarlyArrivalsPanel({ classes }: { classes: ReportClass[] | null }) {
  const [filters, setFilters] = useState<EarlyFilters>({ type: 'teacher' });
  const [currentMonth, setCurrentMonth] = useState<string | null>(null);
  const report = useApiResource<EarlyReport>(earlyPath({ ...filters, limit: LIMIT }), 0, 'Gagal: Peringkat tidak bisa dimuat');
  const downloads = useFileDownload();
  const data = report.data;

  // Bulan berjalan = bulan akhir rentang bawaan (tanpa ?month=), dipakai sebagai batas isian bulan.
  useEffect(() => {
    if (data && !filters.month) setCurrentMonth((m) => m ?? data.date_to.slice(0, 7));
  }, [data, filters.month]);

  function change(next: Partial<EarlyFilters>) {
    downloads.clear();
    setFilters((f) => ({ ...f, ...next }));
  }

  function download(format: ExportFormat) {
    if (!data) return;
    const applied: EarlyFilters = {
      type: data.type,
      period: data.period,
      month: filters.month,
      classroomId: data.classroom ? String(data.classroom.id) : undefined,
    };
    void downloads.start(format, earlyExportPath(format, applied), `paling-awal.${format}`);
  }

  const kind = EARLY_TYPE_NOUNS[data?.type ?? 'teacher'];
  const room = data?.classroom ? ` kelas ${data.classroom.name}` : '';
  return (
    <div className="flex flex-col gap-5">
      <form
        aria-label="Filter peringkat paling awal"
        onSubmit={(e) => e.preventDefault()}
        className="grid grid-cols-1 items-end gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <SelectField
          id="awal-jenis"
          label="Jenis peringkat"
          value={filters.type}
          onChange={(value) => change({ type: value as EarlyType, classroomId: undefined })}
        >
          {(['teacher', 'employee', 'student'] as const).map((t) => (
            <option key={t} value={t}>
              {EARLY_TYPE_LABELS[t]}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="awal-periode"
          label="Periode"
          value={filters.period ?? 'month'}
          onChange={(value) => change({ period: value === 'month' ? undefined : (value as EarlyPeriod) })}
        >
          {(['week', 'month', 'semester'] as const).map((p) => (
            <option key={p} value={p}>
              {EARLY_PERIOD_LABELS[p]}
            </option>
          ))}
        </SelectField>
        <FormField
          id="awal-bulan"
          label="Bulan"
          type="month"
          value={filters.month ?? currentMonth ?? ''}
          max={currentMonth ?? undefined}
          onChange={(value) => change({ month: value && value !== currentMonth ? value : undefined })}
        />
        {filters.type === 'student' && (
          <SelectField id="awal-kelas" label="Kelas" value={filters.classroomId ?? ''} onChange={(value) => change({ classroomId: value || undefined })}>
            <option value="">Semua kelas</option>
            {(classes ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
        )}
      </form>

      {report.error && <StatusMessage variant="danger">{report.error}</StatusMessage>}
      {report.loading && !data && <p className="text-text-muted">Memuat peringkat…</p>}

      {data && (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-lg font-semibold">
              {formatLongDate(data.date_from, false)} – {formatLongDate(data.date_to, false)}
            </p>
            <p className="text-text-muted">
              {`Datang awal = absen paling lambat pukul ${hhmm(data.late_after)} ${timeZoneLabel(data.timezone)} (batas terlambat). `}
              Peringkat: hari datang awal terbanyak; bila sama, rata-rata jam datang paling pagi.
            </p>
            {data.type === 'student' && <p className="font-semibold text-text-muted">{SCAN_NOTE}</p>}
          </div>
          {!data.has_data && (
            <StatusMessage variant="warning">
              {`${data.message ?? 'Data presensi tidak ditemukan'} pada periode ini. Pilih periode lain.`}
            </StatusMessage>
          )}
          <ReportDownloads disabled={!data.has_data} onDownload={download} busy={downloads.busy} result={downloads.result} />
          {data.has_data && (
            <section aria-labelledby="judul-grafik-awal" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
              <h2 id="judul-grafik-awal" className="text-lg font-bold">
                {`${Math.min(CHART_TOP, data.items.length)} ${kind} teratas: hari datang awal`}
              </h2>
              <Suspense fallback={<p className="text-text-muted">Memuat grafik…</p>}>
                <EarlyChart items={data.items.slice(0, CHART_TOP)} />
              </Suspense>
            </section>
          )}
          <DataTable
            caption={`Peringkat datang paling awal ${kind}${room} (${data.total_ranked} orang)`}
            columns={columns(data.type)}
            rows={data.items}
            rowKey={(r) => r.id}
            emptyText="Belum ada yang datang awal pada periode ini"
          />
          {data.total_ranked > data.items.length && (
            <p className="text-text-muted">{`Tabel menampilkan ${data.items.length} teratas dari ${data.total_ranked}. Unduh Excel untuk daftar lengkap.`}</p>
          )}
        </>
      )}
    </div>
  );
}
