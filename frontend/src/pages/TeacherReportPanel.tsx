// S08 tab Guru (F-14; SB9-F-05, SB9-D-08): rekap absen masuk guru per rentang tanggal (API-40),
// detail harian per guru, unduh Excel/PDF (API-41). Bawaan: awal bulan ini sampai hari ini.
// D-59: komponen yang sama dipakai tab Karyawan (`group="karyawan"`), rekapnya terpisah dari guru.
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../components/Button';
import { DataTable, type Column } from '../components/DataTable';
import { FormField, SelectField } from '../components/FormField';
import { ReportDownloads, SummaryChips } from '../components/ReportDownloads';
import { StatusMessage } from '../components/StatusMessage';
import { formatLongDate } from '../lib/format';
import {
  percentText,
  REPORT_STATUS_LABELS,
  REPORT_STATUS_TEXT,
  shortDate,
  teacherExportPath,
  teacherReportPath,
  type ExportFormat,
  type StaffGroup,
  type TeacherDay,
  type TeacherFilters,
  type TeacherReport,
  type TeacherRow,
} from '../lib/reports';
import { useApiResource } from '../lib/useApiResource';
import { useFileDownload } from '../lib/useFileDownload';

const MSG_RANGE = 'Gagal: Rentang tanggal awal tidak boleh melebihi tanggal akhir'; // C200 Fitur 5

const COLUMNS: Column<TeacherRow>[] = [
  {
    key: 'full_name',
    header: 'Nama',
    render: (r) => (
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{r.full_name}</span>
        {!r.is_active && <span className="rounded-full bg-accent-soft px-2 text-accent">nonaktif</span>}
      </span>
    ),
  },
  { key: 'nip', header: 'NBM' },
  { key: 'days', header: 'Hari' },
  { key: 'hadir', header: 'Hadir', render: (r) => <span className="text-success">{r.hadir}</span> },
  { key: 'terlambat', header: 'Terlambat', render: (r) => <span className="text-warning">{r.terlambat}</span> },
  { key: 'alpa', header: 'Alpa', render: (r) => <span className="text-danger">{r.alpa}</span> },
  { key: 'percent', header: 'Kehadiran', render: (r) => <span className="font-semibold">{percentText(r.percent)}</span> },
  { key: 'average_check_in', header: 'Rata-rata jam masuk', render: (r) => r.average_check_in ?? '-' },
];

const SOURCES = { online: 'Online', offline: 'Tanpa internet' } as const;

const DAY_COLUMNS: Column<TeacherDay>[] = [
  { key: 'date', header: 'Tanggal', render: (d) => shortDate(d.date) },
  {
    key: 'status',
    header: 'Status',
    render: (d) => <span className={`font-semibold ${REPORT_STATUS_TEXT[d.status]}`}>{REPORT_STATUS_LABELS[d.status]}</span>,
  },
  { key: 'check_in', header: 'Jam masuk', render: (d) => d.check_in ?? '-' },
  { key: 'source', header: 'Cara absen', render: (d) => (d.source ? SOURCES[d.source] : '-') },
];

export function TeacherReportPanel({ group = 'guru' }: { group?: StaffGroup }) {
  const noun = group; // "guru" atau "karyawan" untuk teks di layar
  const ids = group === 'karyawan' ? 'laporan-karyawan' : 'laporan';
  const [filters, setFilters] = useState<TeacherFilters>(() => (group === 'karyawan' ? { group } : {}));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const report = useApiResource<TeacherReport>(teacherReportPath(filters), 0, `Gagal: Rekap ${noun} tidak bisa dimuat`);
  const downloads = useFileDownload();
  const data = report.data;

  // Isian tanggal diisi periode bawaan dari server; daftar guru dari rekap tanpa filter guru.
  useEffect(() => {
    if (!data) return;
    setFrom((v) => v || data.date_from);
    setTo((v) => v || data.date_to);
    if (data.days === null) setTeachers(data.items);
  }, [data]);

  function apply(event: FormEvent) {
    event.preventDefault();
    if (from && to && from > to) {
      setRangeError(MSG_RANGE);
      return;
    }
    setRangeError(null);
    downloads.clear();
    setFilters((f) => ({ ...f, dateFrom: from || undefined, dateTo: to || undefined }));
  }

  function download(format: ExportFormat) {
    if (!data) return;
    const applied = { dateFrom: data.date_from, dateTo: data.date_to, teacherId: filters.teacherId, group: filters.group };
    void downloads.start(format, teacherExportPath(format, applied), `rekap-${noun}.${format}`);
  }

  const single = data?.days ? data.items[0] : null;
  return (
    <div className="flex flex-col gap-5">
      <form
        aria-label={`Filter rekap ${noun}`}
        onSubmit={apply}
        className="grid grid-cols-1 items-end gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <FormField
          id={`${ids}-dari`}
          label="Dari tanggal"
          type="date"
          value={from}
          onChange={setFrom}
          error={rangeError ?? undefined}
        />
        <FormField id={`${ids}-sampai`} label="Sampai tanggal" type="date" value={to} onChange={setTo} />
        <Button type="submit" variant="secondary">
          Tampilkan
        </Button>
        <SelectField
          id={group === 'karyawan' ? 'laporan-karyawan-pilih' : 'laporan-guru'}
          label={group === 'karyawan' ? 'Karyawan' : 'Guru'}
          value={filters.teacherId ?? ''}
          onChange={(value) => {
            downloads.clear();
            setFilters((f) => ({ ...f, teacherId: value || undefined }));
          }}
        >
          <option value="">{`Semua ${noun}`}</option>
          {teachers.map((t) => (
            <option key={t.teacher_id} value={t.teacher_id}>
              {t.full_name}
            </option>
          ))}
        </SelectField>
      </form>

      {report.error && <StatusMessage variant="danger">{report.error}</StatusMessage>}
      {report.loading && !data && <p className="text-text-muted">{`Memuat rekap ${noun}…`}</p>}

      {data && (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-lg font-semibold">
              {formatLongDate(data.date_from, false)} – {formatLongDate(data.date_to, false)}
            </p>
            <p className="text-text-muted">{`Hari efektif: ${data.school_days.length} hari`}</p>
            <p className="text-text-muted">
              Hari efektif = tanggal yang punya absen guru atau sesi kelas. Hari tanpa absen dihitung Alpa.
            </p>
          </div>
          {!data.has_data && (
            <StatusMessage variant="warning">
              {`${data.message ?? 'Data presensi tidak ditemukan'} pada periode ini. Pilih rentang tanggal lain.`}
            </StatusMessage>
          )}
          <SummaryChips
            label={`Ringkasan ${noun}`}
            items={[
              { text: `Hadir: ${data.totals.hadir}`, className: 'text-success' },
              { text: `Terlambat: ${data.totals.terlambat}`, className: 'text-warning' },
              { text: `Alpa: ${data.totals.alpa}`, className: 'text-danger' },
              { text: `Kehadiran: ${percentText(data.totals.percent)}`, className: 'text-primary' },
            ]}
          />
        </>
      )}

      {data && (
        <ReportDownloads
          disabled={!data.has_data || rangeError !== null}
          onDownload={download}
          busy={downloads.busy}
          result={downloads.result}
        />
      )}

      {data && (
        <DataTable
          caption={`Rekap kehadiran ${noun} (${data.items.length} ${noun})`}
          columns={COLUMNS}
          rows={data.items}
          rowKey={(r) => r.teacher_id}
          emptyText={`Belum ada ${noun}`}
        />
      )}
      {single && data?.days && (
        <DataTable
          caption={`Kehadiran harian ${single.full_name}`}
          columns={DAY_COLUMNS}
          rows={data.days}
          rowKey={(d) => d.date}
          emptyText="Tidak ada hari efektif pada rentang ini"
        />
      )}
    </div>
  );
}
