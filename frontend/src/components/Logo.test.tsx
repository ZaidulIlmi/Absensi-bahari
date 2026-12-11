// F-01: logo sekolah di header; ada tampilan pengganti selama file logo belum tersedia.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Logo, LogoView } from './Logo';

describe('Logo', () => {
  it('menampilkan gambar logo bila file ada', () => {
    render(<LogoView src="/logo.png" />);
    const img = screen.getByRole('img', { name: 'Logo SD Bahari Muhammadiyah 9' });
    expect(img.tagName).toBe('IMG');
    expect(img).toHaveAttribute('src', '/logo.png');
  });

  it('menampilkan pengganti bila file logo belum ada', () => {
    render(<LogoView src={undefined} />);
    const fallback = screen.getByRole('img', { name: 'Logo SD Bahari Muhammadiyah 9' });
    expect(fallback.tagName).not.toBe('IMG');
    expect(fallback).toHaveTextContent('SDBM9');
  });

  it('Logo memakai berkas logo resmi sekolah (bukan pengganti) dan punya nama yang bisa dibaca', () => {
    render(<Logo />);
    const logo = screen.getByRole('img', { name: 'Logo SD Bahari Muhammadiyah 9' });
    expect(logo.tagName).toBe('IMG');
    expect(logo.getAttribute('src')).toMatch(/logo-sd-bahari/);
  });
});
