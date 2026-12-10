// S06 Kelola Data Guru, Kelas, & Siswa (C300 3.4; SB9-F-06, SDBM-UI-03, SDBM-UI-05).
// F-05 membangun bagian Guru; F-06 bagian Kelas dan Siswa (termasuk impor CSV).
// Peran: Admin TU (kelola) dan Kepala Sekolah (lihat saja), Tabel 3.7 C300.
import { useRef, useState, type KeyboardEvent } from 'react';
import { ClassesSection } from './ClassesSection';
import { StudentsSection } from './StudentsSection';
import { TeachersSection } from './TeachersSection';

type Tab = 'guru' | 'kelas' | 'siswa';

const TABS: { id: Tab; label: string }[] = [
  { id: 'guru', label: 'Guru' },
  { id: 'kelas', label: 'Kelas' },
  { id: 'siswa', label: 'Siswa' },
];

export function DataMasterPage() {
  const [active, setActive] = useState<Tab>('guru');
  const buttons = useRef<Record<Tab, HTMLButtonElement | null>>({ guru: null, kelas: null, siswa: null });

  // Pola tab WAI-ARIA: panah kiri/kanan berpindah tab.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const index = TABS.findIndex((t) => t.id === active);
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = TABS[(index + step + TABS.length) % TABS.length].id;
    setActive(next);
    buttons.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Data Master</h1>
          <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent">S06</span>
        </div>
        <p className="text-text-muted">Kelola data guru, kelas, dan siswa yang dipakai untuk absen dan laporan.</p>
      </header>

      <div role="tablist" aria-label="Jenis data" className="flex gap-2 border-b-2 border-primary-soft" onKeyDown={onKeyDown}>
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
              onClick={() => setActive(tab.id)}
              className={`-mb-0.5 min-h-touch min-w-touch border-b-4 px-5 text-base font-semibold ${
                selected ? 'border-primary text-primary' : 'border-transparent text-text-muted'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}>
        {active === 'guru' && <TeachersSection />}
        {active === 'kelas' && <ClassesSection />}
        {active === 'siswa' && <StudentsSection />}
      </div>
    </div>
  );
}
