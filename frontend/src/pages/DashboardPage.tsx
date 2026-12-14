// S05 Dashboard Admin TU / Kepala Sekolah (C300 3.4, mockup Gambar 3.5; SB9-F-05, SB9-NF-14, SDBM-UI-05).
// Ringkasan kehadiran satu tanggal dari API-44 (D-49): kartu guru/siswa/sesi, progres per kelas,
// ringkasan siswa, guru yang belum absen, tren % harian bulan itu, dan aksi cepat per peran.
// F-16: kartu "5 Guru Paling Awal" dan "5 Siswa Paling Awal" bulan itu (API-45; SB9-F-10 sementara).
// D-60: karyawan terpisah dari guru: panel "Karyawan", kolom/garis tren, dan "5 Karyawan Paling Awal".
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { DataTable, type Column } from '../components/DataTable';
import { EarlyRankList } from '../components/EarlyRank';
import { FormField } from '../components/FormField';
import { Icon } from '../components/icons';
import { Note } from '../components/Note';
import { StatusMessage } from '../components/StatusMessage';
import { countsText, summaryPath, type ClassSummary, type DashboardSummary, type MissingTeacher, type TrendDay } from '../lib/dashboard';
import { earlyPath, NO_EARLY, SCAN_NOTE, type EarlyReport, type EarlyType } from '../lib/earlyArrivals';
import { formatLongDate, formatTime, hhmm } from '../lib/format';
import { monthLabel, percentText, REPORT_STATUS_TEXT, shortDate, type ReportStatus } from '../lib/reports';
import { useApiResource } from '../lib/useApiResource';

const TrendChart = lazy(() => import('../components/TrendChart'));

const REFRESH_MS = 60_000; // hari ini: dimuat ulang tiap menit selama halaman terbuka

const STUDENT_ITEMS: { status: ReportStatus; label: string }[] = [
  { status: 'hadir', label: 'Hadir' },
  { status: 'terlambat', label: 'Terlambat' },
  { status: 'sakit', label: 'Sakit' },
  { status: 'izin', label: 'Izin' },
  { status: 'alpa', label: 'Alpa' },
  { status: 'belum', label: 'Belum dipindai' },
];

const TREND_COLUMNS: Column<TrendDay>[] = [
  { key: 'date', header: 'Tanggal', render: (d) => shortDate(d.date) },
  { key: 'teachers_percent', header: 'Guru', render: (d) => percentText(d.teachers_percent) },
  { key: 'employees_percent', header: 'Karyawan', render: (d) => percentText(d.employees_percent) },
  { key: 'students_percent', header: 'Siswa', render: (d) => percentText(d.students_percent) },
];

const QUICK_LINKS: Record<'admin' | 'kepsek', { to: string; label: string; hint: string }[]> = {
  admin: [
    { to: '/data-master', label: 'Data Master', hint: 'Kelola guru, kelas, dan siswa' },
    { to: '/kartu-qr', label: 'Kartu QR', hint: 'Cetak kartu presensi siswa' },
    { to: '/laporan', label: 'Laporan', hint: 'Rekap dan unduh Excel/PDF' },
    { to: '/pengaturan', label: 'Pengaturan', hint: 'Lokasi sekolah dan jam absen' },
  ],
  kepsek: [
    { to: '/laporan', label: 'Laporan', hint: 'Rekap dan unduh Excel/PDF' },
    { to: '/log-audit', label: 'Log Audit', hint: 'Riwayat aktivitas sistem' },
    { to: '/data-master', label: 'Data Master', hint: 'Lihat data guru, kelas, dan siswa' },
  ],
};

function Panel({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="text-lg font-bold">
          {title}
        </h2>
        {aside && <span className="text-text-muted">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** Satu angka ringkasan hari ini. Tanpa ikon hiasan: label dan angkanya sudah cukup jelas. */
function StatCard({ id, label, value, sub }: { id: string; label: string; value: string; sub: string }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1 px-4 py-4 sm:px-5">
      <h2 id={id} className="font-semibold text-text-muted">
        {label}
      </h2>
      <p className="tabular text-3xl font-extrabold tracking-tight">{value}</p>
      <p className="text-text-muted">{sub}</p>
    </section>
  );
}

/** Daftar guru/karyawan yang alpa atau belum absen, ikon + teks + warna (SDBM-UI-03). */
function MissingList({ items }: { items: MissingTeacher[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((m) => {
        const label = m.status === 'alpa' ? 'Alpa' : 'Belum absen';
        return (
          <li key={m.teacher_id} aria-label={`${m.full_name}: ${label}`} className="flex items-center justify-between gap-2">
            <span>{m.full_name}</span>
            <span className={`flex items-center gap-1 font-semibold ${m.status === 'alpa' ? 'text-danger' : 'text-warning'}`}>
              <Icon name={m.status === 'alpa' ? 'danger' : 'warning'} className="h-5 w-5" />
              {label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const EARLY_TITLES: Record<EarlyType, string> = {
  teacher: '5 Guru Paling Awal',
  employee: '5 Karyawan Paling Awal',
  student: '5 Siswa Paling Awal',
};

/** F-16: lima teratas bulan `month` (kosong = bulan berjalan); daftar lengkap di S08 tab Paling Awal. */
function EarlyPanel({ type, month }: { type: EarlyType; month?: string }) {
  const title = EARLY_TITLES[type];
  const early = useApiResource<EarlyReport>(earlyPath({ type, month, limit: 5 }), 0, 'Gagal: Peringkat tidak bisa dimuat');
  const data = early.data;
  return (
    <Panel id={`panel-awal-${type}`} title={title} aside={data ? monthLabel(data.date_to.slice(0, 7)) : undefined}>
      {early.error && <StatusMessage variant="danger">{early.error}</StatusMessage>}
      {early.loading && !data && <p className="text-text-muted">Memuat peringkat…</p>}
      {data &&
        (data.items.length === 0 ? (
          <p className="text-text-muted">{NO_EARLY}</p>
        ) : (
          <EarlyRankList label={title} items={data.items} showClass={type === 'student'} />
        ))}
      {type === 'student' && <p className="text-text-muted">{SCAN_NOTE}</p>}
      <Link to="/laporan?tab=paling-awal" className="inline-flex min-h-touch items-center gap-1 self-start font-semibold text-primary underline">
        Lihat semua peringkat
        <Icon name="chevron-right" className="h-5 w-5" />
      </Link>
    </Panel>
  );
}

const SESSION_LABEL = { open: 'Masih dibuka', closed: 'Ditutup' } as const;

function ClassRow({ item, isToday }: { item: ClassSummary; isToday: boolean }) {
  const status = item.session_status ? SESSION_LABEL[item.session_status] : isToday ? 'Belum dibuka' : 'Tidak ada sesi';
  const statusClass = item.session_status === 'closed' ? 'text-success' : item.session_status === 'open' ? 'text-warning' : 'text-text-muted';
  const present = item.total ? Math.round(((item.counts.hadir + item.counts.terlambat) / item.total) * 100) : 0;
  return (
    <li aria-label={`Kelas ${item.name}`} className="flex flex-col gap-2 rounded-lg border border-line bg-background p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-bold">{`Kelas ${item.name}`}</span>
        <span className="font-semibold">{percentText(item.percent)}</span>
      </div>
      <p className="text-text-muted">
        {item.homeroom_teacher_name} · <span className={`font-semibold ${statusClass}`}>{status}</span>
      </p>
      <div aria-hidden="true" className="h-3 w-full overflow-hidden rounded-full bg-primary-soft">
        <div className="h-3 rounded-full bg-success" style={{ width: `${present}%` }} />
      </div>
      <p>{item.total ? countsText(item.counts) : `${item.active_students} siswa aktif`}</p>
    </li>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const [day, setDay] = useState(''); // '' = hari ini
  const [reload, setReload] = useState(0);
  const [today, setToday] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const summary = useApiResource<DashboardSummary>(summaryPath(day), reload, 'Gagal: Dashboard tidak bisa dimuat');
  const data = summary.data;

  useEffect(() => {
    if (!data) return;
    if (data.is_today) setToday(data.date);
    setLoadedAt(formatTime(new Date().toISOString(), data.timezone));
  }, [data]);

  const todayDate = data?.is_today ? data.date : today;
  const viewingToday = data?.is_today ?? false;
  useEffect(() => {
    if (!viewingToday) return undefined;
    const timer = setInterval(() => setReload((n) => n + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, [viewingToday]);

  function choose(value: string) {
    setDay(value && value !== todayDate ? value : '');
  }

  // Peringkat mengikuti bulan tanggal yang dilihat; bulan berjalan memakai bawaan server.
  const earlyMonth = day && (!todayDate || day.slice(0, 7) !== todayDate.slice(0, 7)) ? day.slice(0, 7) : undefined;
  const links = QUICK_LINKS[user?.role === 'admin' ? 'admin' : 'kepsek'];
  const t = data?.teachers;
  const e = data?.employees;
  const s = data?.students;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">Dashboard</h1>
          </div>
          {data && <p className="text-lg font-semibold">{formatLongDate(data.date)}</p>}
          {data && loadedAt && (
            <p className="text-text-muted">
              {data.is_today ? `Data hari ini, diperbarui pukul ${loadedAt} (otomatis tiap menit)` : 'Data tanggal lampau'}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-56">
            <FormField
              id="dashboard-tanggal"
              label="Tanggal"
              type="date"
              value={day || data?.date || ''}
              max={todayDate ?? undefined}
              onChange={choose}
            />
          </div>
          {day && (
            <Button variant="secondary" onClick={() => setDay('')}>
              Hari ini
            </Button>
          )}
          <Button variant="secondary" onClick={() => setReload((n) => n + 1)} disabled={summary.loading}>
            Muat ulang
          </Button>
        </div>
      </header>

      {summary.error && <StatusMessage variant="danger">{summary.error}</StatusMessage>}
      {summary.loading && !data && <p className="text-text-muted">Memuat ringkasan…</p>}

      {data && t && e && s && (
        <>
          {data.checkin_open && (
            <Note icon="calendar">
              {`Jam absen guru dibuka sampai ${hhmm(data.checkin_end)}. Guru dan karyawan yang belum absen belum dihitung Alpa.`}
            </Note>
          )}
          {!data.has_data && (
            <StatusMessage variant="warning">
              {`${data.message ?? 'Data presensi tidak ditemukan'} pada tanggal ini: belum ada absen guru maupun sesi kelas.`}
            </StatusMessage>
          )}

          {/* Satu pita ringkasan (bukan empat kartu seragam): angka dibaca berurutan dari kiri. */}
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 xl:grid-cols-4 [&>*]:bg-surface">
            <StatCard
              id="kartu-guru-hadir"
              label="Guru hadir"
              value={`${t.hadir + t.terlambat}/${t.total}`}
              sub={t.percent === null ? `${t.terlambat} terlambat` : `${t.terlambat} terlambat · ${percentText(t.percent)}`}
            />
            {data.checkin_open ? (
              <StatCard id="kartu-guru-belum" label="Guru belum absen hari ini" value={String(t.belum_absen)} sub={`dari ${t.total} guru`} />
            ) : (
              <StatCard id="kartu-guru-alpa" label="Guru alpa" value={String(t.alpa)} sub={`dari ${t.total} guru`} />
            )}
            <StatCard
              id="kartu-siswa-hadir"
              label="Siswa hadir"
              value={`${s.hadir + s.terlambat}/${s.total}`}
              sub={s.percent === null ? `${s.belum} belum dipindai` : `${s.belum} belum dipindai · ${percentText(s.percent)}`}
            />
            <StatCard
              id="kartu-sesi"
              label="Sesi kelas ditutup"
              value={`${data.sessions.closed}/${data.sessions.classes}`}
              sub={`${data.sessions.open} masih dibuka · ${data.sessions.not_opened} belum dibuka`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Panel id="panel-kelas" title="Progres per kelas" aside={`${data.sessions.closed} sesi ditutup`}>
                {data.classes.length === 0 ? (
                  <p className="text-text-muted">Belum ada kelas. Tambahkan kelas di Data Master.</p>
                ) : (
                  <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {data.classes.map((item) => (
                      <ClassRow key={item.id} item={item} isToday={data.is_today} />
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
            <div className="flex flex-col gap-4">
              <Panel id="panel-siswa" title="Ringkasan siswa">
                <ul className="flex flex-col gap-2">
                  {STUDENT_ITEMS.map(({ status, label }) => (
                    <li key={status} aria-label={`${label}: ${s[status]}`} className="flex items-center justify-between gap-2">
                      <span className={`flex items-center gap-2 font-semibold ${REPORT_STATUS_TEXT[status]}`}>
                        <span aria-hidden="true" className="h-3 w-3 rounded-full bg-current" />
                        {label}
                      </span>
                      <span className="font-bold">{s[status]}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel id="panel-guru-belum" title="Guru belum absen">
                {t.missing.length === 0 ? (
                  <p className="text-text-muted">
                    {data.school_day && t.total > 0 ? 'Semua guru sudah absen.' : 'Tidak ada guru yang perlu ditandai.'}
                  </p>
                ) : (
                  <MissingList items={t.missing} />
                )}
              </Panel>
              <Panel id="panel-karyawan" title="Karyawan">
                {e.total === 0 ? (
                  <p className="text-text-muted">Belum ada karyawan yang dihitung pada tanggal ini.</p>
                ) : (
                  <>
                    <p className="font-semibold">
                      {`Hadir ${e.hadir + e.terlambat}/${e.total} · ${e.terlambat} terlambat`}
                      {e.percent !== null && ` · ${percentText(e.percent)}`}
                    </p>
                    {e.missing.length === 0 ? (
                      <p className="text-text-muted">{data.school_day ? 'Semua karyawan sudah absen.' : 'Tidak ada karyawan yang perlu ditandai.'}</p>
                    ) : (
                      <MissingList items={e.missing} />
                    )}
                  </>
                )}
              </Panel>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Panel id="panel-tren" title={`Tren kehadiran ${monthLabel(data.trend.month)}`} aside="% hadir + terlambat per hari sekolah">
                {data.trend.days.length === 0 ? (
                  <p className="text-text-muted">Belum ada hari sekolah pada bulan ini.</p>
                ) : (
                  <>
                    <Suspense fallback={<p className="text-text-muted">Memuat grafik…</p>}>
                      <TrendChart days={data.trend.days} />
                    </Suspense>
                    <details className="rounded-lg border border-line bg-background p-3">
                      <summary className="min-h-touch cursor-pointer content-center font-semibold text-primary">Lihat angka per hari</summary>
                      <div className="mt-3">
                        <DataTable caption="Tren kehadiran harian" columns={TREND_COLUMNS} rows={data.trend.days} rowKey={(d) => d.date} />
                      </div>
                    </details>
                  </>
                )}
              </Panel>
            </div>
            <nav aria-label="Aksi cepat" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
              <h2 className="text-lg font-bold">Aksi cepat</h2>
              <ul className="flex flex-col gap-2">
                {links.map((link) => (
                  <li key={link.to}>
                    <Link
                      to={link.to}
                      className="flex min-h-touch items-center justify-between gap-2 rounded-lg border border-line bg-background px-3 py-2 hover:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                    >
                      <span className="flex flex-col">
                        <span className="font-semibold text-primary">{link.label}</span>
                        <span className="text-text-muted">{link.hint}</span>
                      </span>
                      <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-text-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <EarlyPanel type="teacher" month={earlyMonth} />
            <EarlyPanel type="employee" month={earlyMonth} />
            <EarlyPanel type="student" month={earlyMonth} />
          </div>
        </>
      )}
    </div>
  );
}
