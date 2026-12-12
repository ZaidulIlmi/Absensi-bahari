// Kerangka tampilan semua layar setelah masuk: header berlogo, menu per peran, area isi.
// Responsif (SDBM-UI-05): layar HP memakai tombol Menu, layar komputer memakai menu samping.
// D-55: pita header biru laut dengan tepi gelombang (motif logo); menu aktif ditandai bentuk + warna.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router';
import { Icon } from '../components/icons';
import { Logo } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
import { Wave } from '../components/Wave';
import { navigationFor, ROLE_LABELS, type Role } from './navigation';

interface AppShellProps {
  role: Role;
  children: ReactNode;
  /** F-03: nama pengguna yang login dan tombol Keluar (tidak ada di halaman pratinjau). */
  userName?: string;
  onLogout?: () => void;
}

export function AppShell({ role, children, userName, onLogout }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const items = navigationFor(role);

  // Menu HP: Escape menutup menu dan fokus kembali ke tombol Menu (R-26, R-32).
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-background text-text">
      <a
        href="#isi"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-background focus:p-3"
      >
        Lewati ke isi
      </a>

      <header className="text-on-brand">
        <div className="bg-brand">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 pb-1 pt-3">
            <button
              ref={toggleRef}
              type="button"
              className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-lg border-2 border-current transition-colors hover:bg-on-brand hover:text-brand md:hidden"
              aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
              aria-expanded={menuOpen}
              aria-controls="menu-utama"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Icon name={menuOpen ? 'close' : 'menu'} />
            </button>
            <Logo className="h-12 w-12" />
            <div className="min-w-0 flex-1">
              <p className="text-base font-extrabold leading-tight md:text-lg">SD Bahari Muhammadiyah 9</p>
              <p className="leading-tight">
                <span className="hidden sm:inline">Portal Kehadiran Guru &amp; Siswa · </span>
                <span>{ROLE_LABELS[role]}</span>
              </p>
            </div>
            <ThemeToggle />
          </div>
        </div>
        <Wave className="h-3 text-brand md:h-4" />
      </header>

      <div className="mx-auto flex max-w-7xl flex-col md:flex-row">
        <nav
          id="menu-utama"
          aria-label="Menu utama"
          className={`${menuOpen ? 'block' : 'hidden'} w-full border-b border-line px-3 pb-4 md:block md:w-64 md:shrink-0 md:border-b-0 md:pb-6 md:pt-2`}
        >
          {userName && (
            <div className="mb-3 rounded-lg bg-sand px-4 py-3">
              <p className="font-bold">{userName}</p>
              <p className="text-text-muted">{ROLE_LABELS[role]}</p>
            </div>
          )}
          {/* F-19 SDBM-UI-01: jarak antar target sentuh ≥ 8 px. */}
          <ul className="flex flex-col gap-2">
            {items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `relative flex min-h-touch items-center rounded-lg px-4 transition-colors ${
                      isActive
                        ? // Halaman yang sedang dibuka: latar biru muda, huruf tebal, dan garis pink di kiri.
                          'bg-primary-soft font-extrabold text-primary before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-accent'
                        : 'font-semibold text-text hover:bg-surface hover:text-primary'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="mt-4 flex min-h-touch w-full items-center gap-2 rounded-lg border-2 border-line px-4 font-semibold text-text-muted transition-colors hover:border-primary hover:text-primary"
            >
              <Icon name="logout" />
              Keluar
            </button>
          )}
        </nav>

        <main id="isi" className="min-w-0 flex-1 px-4 pb-10 pt-4 md:border-l md:border-line md:px-8 md:pt-6">
          {children}
        </main>
      </div>
    </div>
  );
}
