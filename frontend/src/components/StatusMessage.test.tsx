// F-01 / SDBM-UI-03: pesan status = warna + ikon + teks bahasa Indonesia.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusMessage } from './StatusMessage';

describe('StatusMessage', () => {
  it('berhasil: hijau, ikon centang, role status', () => {
    render(<StatusMessage variant="success">Absen masuk tercatat pukul 06.45.</StatusMessage>);
    const box = screen.getByRole('status');
    expect(box).toHaveTextContent('Absen masuk tercatat pukul 06.45.');
    expect(box.className).toMatch(/\btext-success\b/);
    expect(box.className).toMatch(/\bborder-success\b/);
    expect(box.querySelector('svg[data-icon="success"]')).not.toBeNull();
  });

  it('tersimpan sementara: kuning, ikon peringatan, role status', () => {
    render(<StatusMessage variant="warning">Tersimpan di HP, akan dikirim saat online.</StatusMessage>);
    const box = screen.getByRole('status');
    expect(box.className).toMatch(/\btext-warning\b/);
    expect(box.querySelector('svg[data-icon="warning"]')).not.toBeNull();
  });

  it('gagal: merah (bukan pink), ikon silang, role alert', () => {
    render(<StatusMessage variant="danger">Di luar radius sekolah.</StatusMessage>);
    const box = screen.getByRole('alert');
    expect(box.className).toMatch(/\btext-danger\b/);
    expect(box.className).not.toMatch(/accent/);
    expect(box.querySelector('svg[data-icon="danger"]')).not.toBeNull();
  });

  it('ikon disembunyikan dari pembaca layar, label jenis pesan tetap terbaca', () => {
    render(<StatusMessage variant="danger">Gagal.</StatusMessage>);
    const box = screen.getByRole('alert');
    expect(box.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(box).toHaveTextContent(/^Gagal:/);
  });

  it('teks yang sudah diawali "Gagal:" tidak dibacakan dua kali (F-03)', () => {
    render(<StatusMessage variant="danger">Gagal: Kata sandi lama salah</StatusMessage>);
    expect(screen.getByRole('alert')).toHaveTextContent(/^Gagal: Kata sandi lama salah$/);
  });

  it('judul opsional ditampilkan', () => {
    render(
      <StatusMessage variant="success" title="Berhasil">
        Data guru disimpan.
      </StatusMessage>,
    );
    expect(screen.getByText('Berhasil')).toBeInTheDocument();
  });
});
