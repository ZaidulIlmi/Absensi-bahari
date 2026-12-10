// F-09: komponen kamera rekam wajah (SDBM-UI-04: kotak bidik ≥ 60% tinggi layar + bingkai oval).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../auth/api';
import { mockCamera, type CameraMock } from '../test/camera';
import { CAPTURE_COUNT, CAPTURE_INTERVAL_MS, FaceCapture } from './FaceCapture';

let camera: CameraMock | null = null;

afterEach(() => {
  camera?.restore();
  camera = null;
  vi.useRealTimers();
});

async function startCamera() {
  fireEvent.click(screen.getByRole('button', { name: 'Nyalakan kamera' }));
  await screen.findByRole('button', { name: `Ambil ${CAPTURE_COUNT} foto` });
}

async function captureAll() {
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole('button', { name: `Ambil ${CAPTURE_COUNT} foto` }));
  for (let i = 0; i < CAPTURE_COUNT; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CAPTURE_INTERVAL_MS);
    });
  }
  vi.useRealTimers();
}

describe('FaceCapture', () => {
  it('kotak kamera dengan bingkai oval dan petunjuk posisi', () => {
    camera = mockCamera();
    render(<FaceCapture onSubmit={vi.fn()} />);
    const box = screen.getByRole('region', { name: 'Kotak kamera' });
    expect(box.className).toContain('h-[62vh]'); // ≥ 60% tinggi layar, dengan cadangan pembulatan piksel
    expect(screen.getByTestId('bingkai-oval')).toBeInTheDocument();
    expect(screen.getByText(/Posisikan wajah di dalam oval/)).toBeInTheDocument();
  });

  it('meminta kamera depan tanpa mikrofon', async () => {
    camera = mockCamera();
    render(<FaceCapture onSubmit={vi.fn()} />);
    await startCamera();
    expect(camera.getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
  });

  it('mengambil 3 foto JPEG, mengirim, menampilkan pesan hijau, lalu mematikan kamera', async () => {
    camera = mockCamera();
    const onSubmit = vi.fn(async () => 'Berhasil: Data wajah tersimpan');
    render(<FaceCapture onSubmit={onSubmit} />);
    await startCamera();
    await captureAll();
    expect(onSubmit).toHaveBeenCalledWith([
      'data:image/jpeg;base64,Rk9UTy1',
      'data:image/jpeg;base64,Rk9UTy2',
      'data:image/jpeg;base64,Rk9UTy3',
    ]);
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Data wajah tersimpan');
    expect(camera.stop).toHaveBeenCalled();
  });

  it('server menolak: pesan merah dan bisa diulang', async () => {
    camera = mockCamera();
    const onSubmit = vi.fn(async () => {
      throw new ApiError(422, 'liveness_failed', 'Gagal: Foto 2: Wajah terindikasi foto atau layar.');
    });
    render(<FaceCapture onSubmit={onSubmit} />);
    await startCamera();
    await captureAll();
    expect(await screen.findByRole('alert')).toHaveTextContent('Foto 2: Wajah terindikasi foto atau layar');
    expect(screen.getByRole('button', { name: `Ambil ${CAPTURE_COUNT} foto` })).toBeEnabled();
    expect(camera.stop).not.toHaveBeenCalled();
  });

  it('izin kamera ditolak', async () => {
    camera = mockCamera({ fail: 'NotAllowedError' });
    render(<FaceCapture onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Nyalakan kamera' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Izin kamera ditolak');
  });

  it('kamera tidak ditemukan', async () => {
    camera = mockCamera({ fail: 'NotFoundError' });
    render(<FaceCapture onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Nyalakan kamera' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kamera tidak ditemukan');
  });

  it('tanpa HTTPS (mediaDevices tidak ada)', async () => {
    render(<FaceCapture onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Nyalakan kamera' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kamera hanya bisa dipakai lewat HTTPS');
  });

  it('tombol Matikan kamera menghentikan kamera', async () => {
    camera = mockCamera();
    render(<FaceCapture onSubmit={vi.fn()} />);
    await startCamera();
    fireEvent.click(screen.getByRole('button', { name: 'Matikan kamera' }));
    expect(camera.stop).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Nyalakan kamera' })).toBeInTheDocument();
  });

  it('mode absen (F-10): kamera menyala sendiri, 1 foto, tombol "Ambil Foto"', async () => {
    camera = mockCamera();
    const onSubmit = vi.fn(async () => 'Berhasil: Absen masuk tercatat');
    render(<FaceCapture onSubmit={onSubmit} count={1} autoStart />);
    const button = await screen.findByRole('button', { name: 'Ambil Foto' });
    expect(camera.getUserMedia).toHaveBeenCalledTimes(1);
    vi.useFakeTimers();
    fireEvent.click(button);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CAPTURE_INTERVAL_MS);
    });
    vi.useRealTimers();
    expect(onSubmit).toHaveBeenCalledWith(['data:image/jpeg;base64,Rk9UTy1']);
  });

  it('kamera dimatikan saat komponen ditutup', async () => {
    camera = mockCamera();
    const { unmount } = render(<FaceCapture onSubmit={vi.fn()} />);
    await startCamera();
    unmount();
    expect(camera.stop).toHaveBeenCalled();
  });
});
