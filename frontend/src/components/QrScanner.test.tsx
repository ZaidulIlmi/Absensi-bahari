// F-12: kamera pemindai kartu QR (SDBM-UI-04: kotak bidik ≥ 60% tinggi layar, bingkai persegi).
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockCamera, type CameraMock } from '../test/camera';
import { QrScanner } from './QrScanner';

let camera: CameraMock | null = null;
afterEach(() => {
  camera?.restore();
  camera = null;
});

function decoderReturning(...codes: (string | null)[]) {
  let i = 0;
  return { decode: vi.fn(async () => codes[Math.min(i++, codes.length - 1)]) };
}

describe('QrScanner', () => {
  it('kotak bidik 62vh dengan bingkai persegi, kamera belakang', async () => {
    camera = mockCamera();
    render(<QrScanner onCode={vi.fn()} decoder={decoderReturning(null)} />);
    const box = screen.getByRole('region', { name: 'Kotak kamera pemindai' });
    expect(box.className).toContain('h-[62vh]');
    expect(screen.getByTestId('bingkai-persegi').className).toContain('aspect-square');
    await waitFor(() => expect(camera!.getUserMedia).toHaveBeenCalled());
    const constraints = camera.getUserMedia.mock.calls[0][0] as MediaStreamConstraints;
    expect((constraints.video as MediaTrackConstraints).facingMode).toEqual({ ideal: 'environment' });
    expect(screen.getByLabelText('Gambar kamera belakang').className).not.toContain('-scale-x-100');
  });

  it('kode terbaca → onCode sekali; kode yang sama berulang diabaikan sebentar', async () => {
    camera = mockCamera();
    const onCode = vi.fn();
    render(<QrScanner onCode={onCode} decoder={decoderReturning(null, 'tok-ahmad', 'tok-ahmad', 'tok-ahmad', 'tok-bunga')} />);
    await waitFor(() => expect(onCode).toHaveBeenCalledWith('tok-bunga'), { timeout: 3000 });
    expect(onCode.mock.calls.map((c) => c[0])).toEqual(['tok-ahmad', 'tok-bunga']);
  });

  it('tidak memindai saat dijeda', async () => {
    camera = mockCamera();
    const onCode = vi.fn();
    const decoder = decoderReturning('tok-ahmad');
    render(<QrScanner onCode={onCode} decoder={decoder} paused />);
    await waitFor(() => expect(camera!.getUserMedia).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 400));
    expect(onCode).not.toHaveBeenCalled();
  });

  it('izin kamera ditolak → pesan merah dan tombol coba lagi', async () => {
    camera = mockCamera({ fail: 'NotAllowedError' });
    render(<QrScanner onCode={vi.fn()} decoder={decoderReturning(null)} />);
    expect(await screen.findByText(/Izin kamera ditolak/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nyalakan kamera/ })).toBeInTheDocument();
  });

  it('kamera dimatikan saat komponen ditutup', async () => {
    camera = mockCamera();
    const { unmount } = render(<QrScanner onCode={vi.fn()} decoder={decoderReturning(null)} />);
    await waitFor(() => expect(camera!.getUserMedia).toHaveBeenCalled());
    await screen.findByText(/Arahkan kartu/);
    unmount();
    expect(camera.stop).toHaveBeenCalled();
  });
});
