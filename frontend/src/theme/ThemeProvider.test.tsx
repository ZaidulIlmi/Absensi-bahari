// F-01: mode gelap mengikuti perangkat, bisa diganti manual, pilihan disimpan (AGENTS.md bagian 5).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from '../components/ThemeToggle';
import { mockMatchMedia } from '../test/matchMedia';
import { THEME_STORAGE_KEY, ThemeProvider, useTheme } from './ThemeProvider';

function ShowTheme() {
  const { theme } = useTheme();
  return <p data-testid="tema">{theme}</p>;
}

function renderWithToggle() {
  return render(
    <ThemeProvider>
      <ShowTheme />
      <ThemeToggle />
    </ThemeProvider>,
  );
}

const html = () => document.documentElement;

describe('ThemeProvider', () => {
  it('bawaan mengikuti perangkat: terang', () => {
    mockMatchMedia(false);
    renderWithToggle();
    expect(screen.getByTestId('tema')).toHaveTextContent('light');
    expect(html().dataset.theme).toBe('light');
  });

  it('bawaan mengikuti perangkat: gelap', () => {
    mockMatchMedia(true);
    renderWithToggle();
    expect(screen.getByTestId('tema')).toHaveTextContent('dark');
    expect(html().dataset.theme).toBe('dark');
  });

  it('tombol ganti tema mengubah mode dan menyimpan pilihan', () => {
    renderWithToggle();
    fireEvent.click(screen.getByRole('button', { name: 'Ganti ke mode gelap' }));
    expect(html().dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: 'Ganti ke mode terang' }));
    expect(html().dataset.theme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('pilihan tersimpan dipakai saat aplikasi dibuka lagi', () => {
    mockMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    renderWithToggle();
    expect(html().dataset.theme).toBe('dark');
  });

  it('nilai tersimpan yang rusak diabaikan', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'ungu');
    renderWithToggle();
    expect(html().dataset.theme).toBe('light');
  });

  it('mengikuti perubahan pengaturan perangkat bila belum memilih manual', () => {
    const media = mockMatchMedia(false);
    renderWithToggle();
    act(() => media.setDark(true));
    expect(html().dataset.theme).toBe('dark');
  });

  it('tidak mengikuti perangkat lagi setelah memilih manual', () => {
    const media = mockMatchMedia(false);
    renderWithToggle();
    fireEvent.click(screen.getByRole('button', { name: 'Ganti ke mode gelap' }));
    act(() => media.setDark(false));
    expect(html().dataset.theme).toBe('dark');
  });

  it('tetap jalan bila localStorage tidak bisa dipakai (mode privat)', () => {
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('diblokir');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('diblokir');
    });
    renderWithToggle();
    expect(html().dataset.theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Ganti ke mode gelap' }));
    expect(html().dataset.theme).toBe('dark');
    getSpy.mockRestore();
    setSpy.mockRestore();
  });

  it('useTheme di luar ThemeProvider memberi pesan jelas', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<ShowTheme />)).toThrow(/ThemeProvider/);
    spy.mockRestore();
  });
});
