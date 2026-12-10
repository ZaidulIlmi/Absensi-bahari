// Kamera wajah (F-09 rekam, F-10 absen; SB9-F-09, SB9-F-02, SDBM-UI-04): kotak bidik 62vh (≥ 60% tinggi layar) dengan bingkai
// oval, lalu 3 foto JPEG diambil berurutan dan dikirim lewat `onSubmit` (API-25 / API-08).
// Foto hanya ada di memori browser sampai dikirim; tidak disimpan (SB9-NF-05).
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../auth/api';
import { Button } from './Button';
import { Icon } from './icons';
import { StatusMessage } from './StatusMessage';

export const CAPTURE_COUNT = 3; // sama dengan minimal foto di server (sb9_ml.MIN_ENROLL_PHOTOS)
export const CAPTURE_INTERVAL_MS = 700;
const JPEG_QUALITY = 0.9;

type Phase = 'off' | 'starting' | 'ready' | 'capturing' | 'sending';

const CAMERA_ERRORS: Record<string, string> = {
  NotAllowedError: 'Gagal: Izin kamera ditolak. Izinkan kamera untuk situs ini, lalu coba lagi.',
  SecurityError: 'Gagal: Izin kamera ditolak. Izinkan kamera untuk situs ini, lalu coba lagi.',
  NotFoundError: 'Gagal: Kamera tidak ditemukan di perangkat ini.',
  OverconstrainedError: 'Gagal: Kamera tidak ditemukan di perangkat ini.',
  NotReadableError: 'Gagal: Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.',
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface FaceCaptureProps {
  /** Kirim foto (data URL JPEG); kembalikan pesan berhasil, atau lempar ApiError. */
  onSubmit: (photos: string[]) => Promise<string>;
  /** Jumlah foto: 3 untuk rekam wajah (F-09), 1 untuk absen masuk (F-10). */
  count?: number;
  /** F-10 (SDBM-UI-02): kamera langsung menyala tanpa tombol, agar absen ≤ 3 langkah. */
  autoStart?: boolean;
}

export function FaceCapture({ onSubmit, count = CAPTURE_COUNT, autoStart = false }: FaceCaptureProps) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [phase, setPhase] = useState<Phase>('off');
  const [taken, setTaken] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function stopCamera() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }

  useEffect(() => stopCamera, []);

  const started = useRef(false);
  useEffect(() => {
    if (autoStart && !started.current) {
      started.current = true;
      void startCamera();
    }
    // startCamera hanya dipanggil sekali saat layar dibuka.
  }, [autoStart]);

  async function startCamera() {
    setError(null);
    setSuccess(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Gagal: Kamera hanya bisa dipakai lewat HTTPS atau di peramban yang mendukung kamera.');
      return;
    }
    setPhase('starting');
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      stream.current = media;
      if (video.current) {
        video.current.srcObject = media;
        await video.current.play().catch(() => undefined);
      }
      setPhase('ready');
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      setError(CAMERA_ERRORS[name] ?? 'Gagal: Kamera tidak bisa dinyalakan. Coba lagi.');
      setPhase('off');
    }
  }

  function grab(): string {
    const el = video.current as HTMLVideoElement;
    const canvas = document.createElement('canvas');
    canvas.width = el.videoWidth || 640;
    canvas.height = el.videoHeight || 480;
    canvas.getContext('2d')?.drawImage(el, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  }

  async function capture() {
    setError(null);
    setSuccess(null);
    setPhase('capturing');
    const photos: string[] = [];
    for (let i = 0; i < count; i++) {
      setTaken(i);
      await wait(CAPTURE_INTERVAL_MS);
      photos.push(grab());
    }
    setTaken(count);
    setPhase('sending');
    try {
      const message = await onSubmit(photos);
      stopCamera();
      setSuccess(message);
      setPhase('off');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal: Data wajah tidak bisa disimpan. Coba lagi.');
      setPhase('ready');
    }
  }

  function turnOff() {
    stopCamera();
    setPhase('off');
  }

  const live = phase === 'ready' || phase === 'capturing' || phase === 'sending';
  const busy = phase === 'capturing' || phase === 'sending' || phase === 'starting';

  return (
    <div className="flex flex-col gap-4">
      <div
        role="region"
        aria-label="Kotak kamera"
        className="relative h-[62vh] min-h-80 w-full overflow-hidden rounded-xl border-2 border-primary-soft bg-surface"
      >
        <video
          ref={video}
          muted
          playsInline
          autoPlay
          aria-label="Gambar kamera depan"
          className={`absolute inset-0 h-full w-full -scale-x-100 object-cover ${live ? '' : 'invisible'}`}
        />
        {!live && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-text-muted">
            <Icon name="camera" className="h-12 w-12" />
            <p>{phase === 'starting' ? 'Menyalakan kamera…' : 'Kamera belum menyala'}</p>
          </div>
        )}
        <div
          data-testid="bingkai-oval"
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 aspect-[3/4] h-[72%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-4 border-dashed border-accent outline outline-2 outline-background"
        />
        {(phase === 'capturing' || phase === 'sending') && (
          <p className="absolute inset-x-0 bottom-0 bg-background p-3 text-center font-semibold" aria-live="polite">
            {phase === 'capturing'
              ? count > 1
                ? `Foto ${Math.min(taken + 1, count)} dari ${count} — tahan posisi`
                : 'Tahan posisi…'
              : 'Memeriksa wajah…'}
          </p>
        )}
      </div>

      <p className="text-text-muted">
        Posisikan wajah di dalam oval, lihat lurus ke kamera, pastikan cahaya dari depan, dan hanya Anda yang
        terlihat. Lepas masker dan kacamata hitam.
      </p>

      {error && <StatusMessage variant="danger">{error}</StatusMessage>}
      {success && <StatusMessage variant="success">{success}</StatusMessage>}

      <div className="flex flex-wrap gap-3">
        {live ? (
          <>
            <Button onClick={capture} disabled={busy}>
              {phase === 'capturing' ? 'Mengambil foto…' : phase === 'sending' ? 'Memeriksa…' : count > 1 ? `Ambil ${count} foto` : 'Ambil Foto'}
            </Button>
            <Button variant="secondary" onClick={turnOff} disabled={busy}>
              Matikan kamera
            </Button>
          </>
        ) : (
          <Button onClick={startCamera} disabled={busy}>
            <Icon name="camera" className="h-5 w-5" />
            Nyalakan kamera
          </Button>
        )}
      </div>
    </div>
  );
}
