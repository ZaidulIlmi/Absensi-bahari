// S08 tab Siswa dan Rekap Kelas guru wali (F-14; SB9-F-05, SB9-D-08, SDBM-UI-05): rekap per siswa
// satu kelas satu bulan (API-42), per tanggal sesi, unduh Excel/PDF (API-43), koreksi status (API-37).
import { useEffect, useState } from 'react';
import {
  monthLabel,
  percentText,
  REPORT_STATUS_LABELS,
  REPORT_STATUS_TEXT,
  shortDate,
  studentExportPath,
  studentReportPath,
  type ExportFormat,
  type ReportClass,
  type SessionDay,
  type StudentReport,
  type StudentRow,
} from '../lib/reports';
import { useApiResource } from '../lib/useApiResource';
import { useFileDownload } from '../lib/useFileDownload';
import { Button } from './Button';
import { DataTable, type Column } from './DataTable';
import { FormField, SelectField } from './FormField';
import { ReportDownloads, SummaryChips } from './ReportDownloads';
import { SessionCorrection } from './SessionCorrection';
import { StatusMessage } from './StatusMessage';

const COUNT_KEYS = ['hadir', 'terlambat', 'sakit', 'izin', 'alpa', 'belum'] as const;

function countColumns<T extends { counts: Record<(typeof COUNT_KEYS)[number], number> }>(): Column<T>[] {
  return COUNT_KEYS.map((key) => ({
    key,
    header: REPORT_STATUS_LABELS[key],
    render: (row: T) => <span className={REPORT_STATUS_TEXT[key]}>{row.counts[key]}</span>,
  }));
}

const STUDENT_COLUMNS: Column<StudentRow>[] = [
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
  { key: 'nis', header: 'NIS' },
  ...countColumns<StudentRow>(),
  { key: 'days', header: 'Hari' },
  { key: 'percent', header: 'Kehadiran', render: (r) => <span className="font-semibold">{percentText(r.percent)}</span> },
];

interface StudentReportPanelProps {
  classes: ReportClass[];
  /** Admin TU dan guru wali boleh mengoreksi status (API-37); Kepala Sekolah hanya melihat. */
  canCorrect: boolean;
}

export function StudentReportPanel({ classes, canCorrect }: StudentReportPanelProps) {
  const [classroomId, setClassroomId] = useState('');
  const [month, setMonth] = useState('');
  const [reload, setReload] = useState(0);
  const [correcting, setCorrecting] = useState<SessionDay | null>(null);
  const downloads = useFileDownload();
  const report = useApiResource<StudentReport>(
    classroomId ? studentReportPath(classroomId, month) : null,
    reload,
    'Gagal: Rekap siswa tidak bisa dimuat',
  );
  // Jawaban lama (kelas sebelumnya) tidak ditampilkan saat kelas berganti.
  const data = report.data && String(report.data.classroom.id) === classroomId ? report.data : null;

  // Satu kelas saja (guru wali dengan satu kelas) → langsung dipilih: unduh tetap ≤ 2 klik.
  useEffect(() => {
    if (classes.length === 1 && !classroomId) setClassroomId(String(classes[0].id));
  }, [classes, classroomId]);

  function choose(update: () => void) {
    update();
    setCorrecting(null);
    downloads.clear();
  }

  function download(format: ExportFormat) {
    if (!data) return;
    const name = `rekap-siswa-${data.classroom.name}-${data.month}.${format}`;
    void downloads.start(format, studentExportPath(format, data.month, String(data.classroom.id)), name);
  }

  const dayColumns: Column<SessionDay>[] = [
    { key: 'date', header: 'Tanggal', render: (d) => shortDate(d.date) },
    {
      key: 'status',
      header: 'Sesi',
      render: (d) =>
        d.status === 'open' ? <span className="font-semibold text-warning">Masih dibuka</span> : 'Ditutup',
    },
    // Aksi di depan agar tombol Koreksi terlihat tanpa geser samping di HP.
    ...(canCorrect
      ? [
          {
            key: 'aksi',
            header: 'Aksi',
            render: (d: SessionDay) => (
              <Button variant="secondary" aria-label={`Koreksi ${shortDate(d.date)}`} onClick={() => setCorrecting(d)}>
                Koreksi
              </Button>
            ),
          },
        ]
      : []),
    ...countColumns<SessionDay>(),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 items-end gap-4 rounded-xl border-2 border-primary-soft bg-surface p-4 sm:grid-cols-2">
        <SelectField
          id="laporan-kelas"
          label="Kelas"
          value={classroomId}
          onChange={(value) => choose(() => setClassroomId(value))}
        >
          {classes.length !== 1 && <option value="">Pilih kelas</option>}
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {`${c.name} (${c.active_student_count} siswa aktif)`}
            </option>
          ))}
        </SelectField>
        <FormField
          id="laporan-bulan"
          label="Bulan"
          type="month"
          value={month || data?.month || ''}
          disabled={!classroomId}
          onChange={(value) => choose(() => setMonth(value))}
        />
      </div>

      {!classroomId && <p className="text-text-muted">Pilih kelas untuk melihat rekap siswa.</p>}
      {report.error && classroomId && <StatusMessage variant="danger">{report.error}</StatusMessage>}
      {report.loading && !data && classroomId && <p className="text-text-muted">Memuat rekap siswa…</p>}

      {data && (
        <>
          <div className="flex flex-col gap-1">
            <p className="text-lg font-semibold">{`${monthLabel(data.month)} · Wali kelas: ${data.classroom.homeroom_teacher_name}`}</p>
            <p className="text-text-muted">Kehadiran = (Hadir + Terlambat) ÷ hari yang tercatat. Belum = sesi masih dibuka.</p>
          </div>
          {!data.has_data && (
            <StatusMessage variant="warning">
              {`${data.message ?? 'Data presensi tidak ditemukan'} untuk kelas ${data.classroom.name} pada ${monthLabel(data.month)}.`}
            </StatusMessage>
          )}
          {data.has_data && (
            <SummaryChips
              label="Ringkasan siswa"
              items={[
                ...COUNT_KEYS.map((key) => ({
                  text: `${REPORT_STATUS_LABELS[key]}: ${data.totals[key]}`,
                  className: REPORT_STATUS_TEXT[key],
                })),
                { text: `Kehadiran: ${percentText(data.totals.percent)}`, className: 'text-primary' },
              ]}
            />
          )}
        </>
      )}

      {data && (
        <ReportDownloads
          disabled={!data.has_data}
          onDownload={download}
          busy={downloads.busy}
          result={downloads.result}
        />
      )}

      {data?.has_data && (
        <>
          <DataTable
            caption={`Rekap kehadiran siswa kelas ${data.classroom.name} (${data.items.length} siswa)`}
            columns={STUDENT_COLUMNS}
            rows={data.items}
            rowKey={(r) => r.student_id}
          />
          <DataTable
            caption="Kehadiran per tanggal sesi"
            columns={dayColumns}
            rows={data.days}
            rowKey={(d) => d.session_id}
          />
        </>
      )}

      {correcting && data && (
        <SessionCorrection
          key={correcting.session_id}
          sessionId={correcting.session_id}
          date={correcting.date}
          onChanged={() => setReload((n) => n + 1)}
          onClose={() => setCorrecting(null)}
        />
      )}
    </div>
  );
}
