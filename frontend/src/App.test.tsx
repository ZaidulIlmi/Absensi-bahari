// F-00: tes contoh frontend (Vitest + Testing Library).
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App', () => {
  it('menampilkan nama sistem', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { name: /Sistem Informasi Kehadiran/i }),
    ).toBeInTheDocument();
  });

  it('menampilkan nama sekolah', () => {
    render(<App />);
    expect(screen.getByText(/SD Bahari Muhammadiyah 9/i)).toBeInTheDocument();
  });
});
