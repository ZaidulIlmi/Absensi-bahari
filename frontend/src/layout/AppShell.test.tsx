// F-01: kerangka tampilan — header berlogo, navigasi per peran, menu responsif.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../theme/ThemeProvider';
import { AppShell } from './AppShell';
import { navigationFor, type Role } from './navigation';

const labels = (role: Role) => navigationFor(role).map((item) => item.label);

describe('navigationFor', () => {
  it('Admin TU: dashboard, data master, kartu QR, laporan, log audit, pengaturan', () => {
    expect(labels('admin')).toEqual(['Dashboard', 'Data Master', 'Kartu QR', 'Laporan', 'Log Audit', 'Pengaturan']);
  });

  it('Kepala Sekolah: dashboard, laporan, log audit (tanpa kelola data)', () => {
    expect(labels('kepsek')).toEqual(['Dashboard', 'Laporan', 'Log Audit']);
  });

  it('Guru: beranda, absen masuk, pindai kartu, rekam wajah (tanpa menu admin)', () => {
    expect(labels('guru')).toEqual(['Beranda', 'Absen Masuk', 'Pindai Kartu', 'Rekam Wajah']);
  });

  it('tidak ada menu absen pulang (AGENTS.md 6.8)', () => {
    for (const role of ['admin', 'kepsek', 'guru'] as Role[]) {
      expect(labels(role).join(' ')).not.toMatch(/pulang/i);
    }
  });

  it('kode layar C300 dicantumkan dan path unik', () => {
    const all = (['admin', 'kepsek', 'guru'] as Role[]).flatMap(navigationFor);
    const screens = new Set(all.map((item) => item.screen).filter(Boolean));
    for (const code of ['S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08']) {
      expect(screens.has(code)).toBe(true);
    }
    for (const role of ['admin', 'kepsek', 'guru'] as Role[]) {
      const paths = navigationFor(role).map((item) => item.to);
      expect(new Set(paths).size).toBe(paths.length);
    }
  });
});

function renderShell(role: Role, path = '/laporan') {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppShell role={role}>
          <p>Isi halaman</p>
        </AppShell>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe('AppShell', () => {
  it('header berisi logo, nama sekolah, dan tombol ganti tema', () => {
    renderShell('admin');
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('img', { name: 'Logo SD Bahari Muhammadiyah 9' })).toBeInTheDocument();
    expect(within(header).getByText('SD Bahari Muhammadiyah 9')).toBeInTheDocument();
    expect(within(header).getByRole('button', { name: /Ganti ke mode/ })).toBeInTheDocument();
  });

  it('menampilkan isi halaman di area utama', () => {
    renderShell('admin');
    expect(within(screen.getByRole('main')).getByText('Isi halaman')).toBeInTheDocument();
  });

  it('menu sesuai peran dan menandai halaman aktif', () => {
    renderShell('admin', '/laporan');
    const nav = screen.getByRole('navigation', { name: 'Menu utama' });
    expect(within(nav).getByRole('link', { name: /Laporan/ })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: /Dashboard/ })).not.toHaveAttribute('aria-current');
  });

  it('guru tidak melihat menu Pengaturan', () => {
    renderShell('guru', '/guru');
    const nav = screen.getByRole('navigation', { name: 'Menu utama' });
    expect(within(nav).queryByRole('link', { name: /Pengaturan/ })).toBeNull();
    expect(within(nav).getByRole('link', { name: /Absen Masuk/ })).toBeInTheDocument();
  });

  it('menampilkan nama peran', () => {
    renderShell('kepsek', '/dashboard');
    expect(screen.getByText('Kepala Sekolah')).toBeInTheDocument();
  });

  it('tombol menu (layar HP) membuka dan menutup navigasi', () => {
    renderShell('admin');
    const button = screen.getByRole('button', { name: 'Buka menu' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Tutup menu' })).toHaveAttribute('aria-expanded', 'true');
    // Memilih menu menutup navigasi lagi.
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Menu utama' })).getByRole('link', { name: /Dashboard/ }));
    expect(screen.getByRole('button', { name: 'Buka menu' })).toHaveAttribute('aria-expanded', 'false');
  });
});
