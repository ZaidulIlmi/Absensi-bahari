// Kerangka tampilan semua layar setelah masuk: header berlogo, menu per peran, area isi.
// Responsif (SDBM-UI-05): layar HP memakai tombol Menu, layar komputer memakai menu samping.
import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router';
import { Icon } from '../components/icons';
import { Logo } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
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
  const items = navigationFor(role);

  return (
    <div className="min-h-screen bg-background text-text">
      <a
        href="#isi"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-background focus:p-3"
      >
        Lewati ke isi
      </a>

      <header className="bg-primary text-on-primary">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2">
          <button
            type="button"
            className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-lg border-2 border-current md:hidden"
            aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={menuOpen}
            aria-controls="menu-utama"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} />
          </button>
          <Logo className="h-12 w-12" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold leading-tight md:text-lg">SD Bahari Muhammadiyah 9</p>
            <p className="leading-tight">
              <span className="hidden sm:inline">Portal Kehadiran Guru &amp; Siswa · </span>
              <span>{ROLE_LABELS[role]}</span>
            </p>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col md:flex-row">
        <nav
          id="menu-utama"
          aria-label="Menu utama"
          className={`${menuOpen ? 'block' : 'hidden'} w-full border-b-2 border-primary-soft p-3 md:block md:w-64 md:shrink-0 md:border-b-0 md:border-r-2`}
        >
          {userName && (
            <div className="mb-2 border-b-2 border-primary-soft px-4 pb-2">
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
                    `flex min-h-touch items-center rounded-lg px-4 font-semibold ${
                      isActive ? 'bg-primary text-on-primary' : 'text-text hover:bg-primary-soft'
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
              className="mt-2 flex min-h-touch w-full items-center gap-2 rounded-lg border-2 border-primary px-4 font-semibold text-primary hover:bg-primary-soft"
            >
              <Icon name="logout" />
              Keluar
            </button>
          )}
        </nav>

        <main id="isi" className="min-w-0 flex-1 p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
