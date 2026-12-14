// F-01: kerangka tampilan — header berlogo, navigasi per peran, menu responsif.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../theme/ThemeProvider';
import { AppShell } from './AppShell';
import { canAccess, homePathFor, navigationFor, ROLE_LABELS, type Role } from './navigation';

const labels = (role: Role) => navigationFor(role).map((item) => item.label);

describe('navigationFor', () => {
  // F-03: disesuaikan dengan Tabel 3.7 C300 (docs/decisions.md D-14, D-27).
  it('Admin TU: dashboard, data master, kartu QR, laporan, log audit, pengaturan, akun', () => {
    expect(labels('admin')).toEqual([
      'Dashboard',
      'Data Master',
      'Kartu QR',
      'Laporan',
      'Log Audit',
      'Pengaturan',
      'Akun Saya',
    ]);
  });

  it('Kepala Sekolah: data master dan pengaturan (baca saja), juga absen masuk seperti guru, tanpa kartu QR', () => {
    expect(labels('kepsek')).toEqual([
      'Dashboard',
      'Absen Masuk',
      'Data Master',
      'Laporan',
      'Log Audit',
      'Pengaturan',
      'Riwayat Saya',
      'Rekam Wajah',
      'Akun Saya',
    ]);
    expect(labels('kepsek')).not.toContain('Pindai Kartu');
    expect(labels('kepsek')).not.toContain('Kartu QR');
  });

  it('Guru: beranda, absen, pindai, riwayat, rekap kelas wali, rekam wajah, akun (tanpa menu admin)', () => {
    expect(labels('guru')).toEqual([
      'Beranda',
      'Absen Masuk',
      'Pindai Kartu',
      'Riwayat Saya',
      'Rekap Kelas',
      'Rekam Wajah',
      'Akun Saya',
    ]);
  });

  it('Karyawan (D-58): seperti guru tanpa pindai kartu dan rekap kelas', () => {
    expect(labels('karyawan')).toEqual(['Beranda', 'Absen Masuk', 'Riwayat Saya', 'Rekam Wajah', 'Akun Saya']);
    expect(canAccess('karyawan', '/guru/pindai')).toBe(false);
    expect(canAccess('karyawan', '/guru/rekap')).toBe(false);
    expect(canAccess('karyawan', '/guru/absen')).toBe(true);
    expect(homePathFor('karyawan')).toBe('/guru');
    expect(ROLE_LABELS.karyawan).toBe('Karyawan');
  });

  it('beranda per peran (SB9-F-08)', () => {
    expect(homePathFor('admin')).toBe('/dashboard');
    expect(homePathFor('kepsek')).toBe('/dashboard');
    expect(homePathFor('guru')).toBe('/guru');
  });

  it('canAccess: hanya halaman di menu perannya', () => {
    expect(canAccess('guru', '/guru/absen')).toBe(true);
    expect(canAccess('guru', '/data-master')).toBe(false);
    expect(canAccess('kepsek', '/pengaturan')).toBe(true);
    expect(canAccess('kepsek', '/kartu-qr')).toBe(false);
    expect(canAccess('admin', '/guru/absen')).toBe(false);
    expect(canAccess('admin', '/akun')).toBe(true);
    expect(canAccess('admin', '/tidak-ada')).toBe(false);
  });

  it('tidak ada menu absen pulang (AGENTS.md 6.8)', () => {
    for (const role of ['admin', 'kepsek', 'guru', 'karyawan'] as Role[]) {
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

function renderShell(role: Role, path = '/laporan', onLogout = () => {}) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppShell role={role} userName="Pengguna Uji" onLogout={onLogout}>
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

  it('nama pengguna dan tombol Keluar ada di menu', () => {
    let keluar = 0;
    renderShell('guru', '/guru', () => keluar++);
    const nav = screen.getByRole('navigation', { name: 'Menu utama' });
    expect(within(nav).getByText('Pengguna Uji')).toBeInTheDocument();
    fireEvent.click(within(nav).getByRole('button', { name: 'Keluar' }));
    expect(keluar).toBe(1);
  });

  it('menampilkan nama peran', () => {
    renderShell('kepsek', '/dashboard');
    expect(within(screen.getByRole('banner')).getByText('Kepala Sekolah')).toBeInTheDocument();
  });

  it('menu HP: Escape menutup menu dan fokus kembali ke tombol Menu', () => {
    renderShell('admin');
    const button = screen.getByRole('button', { name: 'Buka menu' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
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
