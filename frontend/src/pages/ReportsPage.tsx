// S08 Laporan Rekap Kehadiran (C300 3.4; SB9-F-05, SB9-D-08, SDBM-UI-05).
// Peran: Admin TU (lihat, unduh, koreksi status siswa) dan Kepala Sekolah (lihat, unduh); Tabel 3.7.
// F-16: tab "Paling Awal" (SB9-F-10 sementara); `?tab=paling-awal` membukanya langsung dari S05.
import { useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { EarlyArrivalsPanel } from '../components/EarlyArrivalsPanel';
import { StatusMessage } from '../components/StatusMessage';
import { StudentReportPanel } from '../components/StudentReportPanel';
import type { ReportClass } from '../lib/reports';
import { useApiResource } from '../lib/useApiResource';
import { TeacherReportPanel } from './TeacherReportPanel';

type Tab = 'guru' | 'karyawan' | 'siswa' | 'paling-awal';

const TABS: { id: Tab; label: string; panel: string }[] = [
  { id: 'guru', label: 'Guru', panel: 'Rekap guru' },
  // D-59: karyawan direkap terpisah dari guru (guru + Kepala Sekolah).
  { id: 'karyawan', label: 'Karyawan', panel: 'Rekap karyawan' },
  { id: 'siswa', label: 'Siswa', panel: 'Rekap siswa' },
  { id: 'paling-awal', label: 'Paling Awal', panel: 'Peringkat paling awal' },
];

function initialTab(value: string | null): Tab {
  return TABS.some((t) => t.id === value) ? (value as Tab) : 'guru';
}

export function ReportsPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [active, setActive] = useState<Tab>(() => initialTab(params.get('tab')));
  // Panel siswa dan peringkat dipasang (dan memuat data) saat tabnya pertama kali dibuka.
  const [opened, setOpened] = useState<Set<Tab>>(() => new Set(['guru', active]));
  const buttons = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const classes = useApiResource<{ items: ReportClass[] }>(
    opened.has('siswa') || opened.has('paling-awal') ? '/reports/classes' : null,
    0,
    'Gagal: Daftar kelas tidak bisa dimuat',
  );

  function select(tab: Tab) {
    setActive(tab);
    setOpened((s) => (s.has(tab) ? s : new Set(s).add(tab)));
  }

  // Pola tab WAI-ARIA: panah kiri/kanan berpindah tab (berputar).
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const index = TABS.findIndex((t) => t.id === active);
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = TABS[(index + step + TABS.length) % TABS.length].id;
    select(next);
    buttons.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title">Laporan Rekap Kehadiran</h1>
        </div>
        <p className="text-text-muted">Rekap absen guru, karyawan, dan siswa, unduh sebagai Excel atau PDF.</p>
      </header>

      <div role="tablist" aria-label="Jenis laporan" className="flex flex-wrap gap-2 border-b-2 border-line" onKeyDown={onKeyDown}>
        {TABS.map((tab) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                buttons.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.id)}
              className={`-mb-0.5 min-h-touch min-w-touch border-b-4 px-5 text-base font-semibold ${
                selected ? 'border-primary text-primary' : 'border-transparent text-text-muted hover:border-line hover:text-text'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Panel yang sudah dibuka tetap terpasang agar filter tidak hilang saat berganti tab. */}
      <div role="tabpanel" id="panel-guru" aria-label="Rekap guru" hidden={active !== 'guru'}>
        <TeacherReportPanel />
      </div>
      <div role="tabpanel" id="panel-karyawan" aria-label="Rekap karyawan" hidden={active !== 'karyawan'}>
        {opened.has('karyawan') && <TeacherReportPanel group="karyawan" />}
      </div>
      <div role="tabpanel" id="panel-siswa" aria-label="Rekap siswa" hidden={active !== 'siswa'}>
        {opened.has('siswa') && (
          <>
            {classes.error && <StatusMessage variant="danger">{classes.error}</StatusMessage>}
            {classes.loading && !classes.data && <p className="text-text-muted">Memuat daftar kelas…</p>}
            {classes.data && <StudentReportPanel classes={classes.data.items} canCorrect={user?.role === 'admin'} />}
          </>
        )}
      </div>
      <div role="tabpanel" id="panel-paling-awal" aria-label="Peringkat paling awal" hidden={active !== 'paling-awal'}>
        {opened.has('paling-awal') && <EarlyArrivalsPanel classes={classes.data?.items ?? null} />}
      </div>
    </div>
  );
}
