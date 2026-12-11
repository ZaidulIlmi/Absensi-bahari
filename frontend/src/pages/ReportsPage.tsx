// S08 Laporan Rekap Kehadiran (C300 3.4; SB9-F-05, SB9-D-08, SDBM-UI-05).
// Peran: Admin TU (lihat, unduh, koreksi status siswa) dan Kepala Sekolah (lihat, unduh); Tabel 3.7.
import { useRef, useState, type KeyboardEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { StatusMessage } from '../components/StatusMessage';
import { StudentReportPanel } from '../components/StudentReportPanel';
import type { ReportClass } from '../lib/reports';
import { useApiResource } from '../lib/useApiResource';
import { TeacherReportPanel } from './TeacherReportPanel';

type Tab = 'guru' | 'siswa';

const TABS: { id: Tab; label: string }[] = [
  { id: 'guru', label: 'Guru' },
  { id: 'siswa', label: 'Siswa' },
];

export function ReportsPage() {
  const { user } = useAuth();
  const [active, setActive] = useState<Tab>('guru');
  const [siswaOpened, setSiswaOpened] = useState(false);
  const buttons = useRef<Record<Tab, HTMLButtonElement | null>>({ guru: null, siswa: null });
  const classes = useApiResource<{ items: ReportClass[] }>(
    siswaOpened ? '/reports/classes' : null,
    0,
    'Gagal: Daftar kelas tidak bisa dimuat',
  );

  // Daftar kelas baru dimuat saat tab Siswa pertama kali dibuka.
  function select(tab: Tab) {
    setActive(tab);
    if (tab === 'siswa') setSiswaOpened(true);
  }

  // Pola tab WAI-ARIA: panah kiri/kanan berpindah tab.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const next = active === 'guru' ? 'siswa' : 'guru';
    select(next);
    buttons.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Laporan Rekap Kehadiran</h1>
          <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent">S08</span>
        </div>
        <p className="text-text-muted">Rekap absen guru dan siswa, unduh sebagai Excel atau PDF.</p>
      </header>

      <div role="tablist" aria-label="Jenis laporan" className="flex gap-2 border-b-2 border-primary-soft" onKeyDown={onKeyDown}>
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
                selected ? 'border-primary text-primary' : 'border-transparent text-text-muted'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Kedua panel tetap terpasang agar filter tidak hilang saat berganti tab. */}
      <div role="tabpanel" id="panel-guru" aria-label="Rekap guru" hidden={active !== 'guru'}>
        <TeacherReportPanel />
      </div>
      <div role="tabpanel" id="panel-siswa" aria-label="Rekap siswa" hidden={active !== 'siswa'}>
        {classes.error && <StatusMessage variant="danger">{classes.error}</StatusMessage>}
        {classes.loading && !classes.data && <p className="text-text-muted">Memuat daftar kelas…</p>}
        {classes.data && <StudentReportPanel classes={classes.data.items} canCorrect={user?.role === 'admin'} />}
      </div>
    </div>
  );
}
