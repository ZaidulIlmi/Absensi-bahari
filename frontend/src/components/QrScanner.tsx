// Kamera pemindai kartu QR siswa (F-12; SB9-F-03, SB9-NF-03, SDBM-UI-04): kamera belakang langsung
// menyala, kotak bidik 62vh (≥ 60% tinggi layar) dengan bingkai persegi. Bagian di dalam bingkai
// dipotong ke kanvas dan didekode ±8 kali per detik; kode yang sama berulang diabaikan sebentar agar
// kartu yang masih ditahan di depan kamera tidak dipindai dua kali.
import { useEffect, useRef, useState } from 'react';
import { CAMERA_UNSUPPORTED, cameraErrorMessage } from '../lib/camera';
import { createDecoder, type Decoder } from '../scan/decoder';
import { Button } from './Button';
import { Icon } from './icons';
import { StatusMessage } from './StatusMessage';

export const SCAN_INTERVAL_MS = 120;
export const REPEAT_IGNORE_MS = 2500;
const CROP = 0.7; // sama dengan ukuran bingkai persegi (70% sisi pendek)
const DECODE_SIZE = 480;

type Phase = 'off' | 'starting' | 'live';

interface QrScannerProps {
  onCode: (text: string) => void;
  /** Jeda pemindaian (mis. saat menunggu jawaban atau dialog terbuka); kamera tetap menyala. */
  paused?: boolean;
  /** Untuk tes: dekoder pengganti. Bawaan: BarcodeDetector atau jsQR. */
  decoder?: Decoder;
}

export function QrScanner({ onCode, paused = false, decoder }: QrScannerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const decoderRef = useRef<Decoder | null>(decoder ?? null);
  const last = useRef<{ text: string; at: number } | null>(null);
  const pausedRef = useRef(paused);
  const onCodeRef = useRef(onCode);
  const [phase, setPhase] = useState<Phase>('off');
  const [error, setError] = useState<string | null>(null);

  pausedRef.current = paused;
  onCodeRef.current = onCode;

  function stopCamera() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }

  async function startCamera() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(CAMERA_UNSUPPORTED);
      return;
    }
    setPhase('starting');
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      stream.current = media;
      if (video.current) {
        video.current.srcObject = media;
        await video.current.play().catch(() => undefined);
      }
      decoderRef.current ??= await createDecoder();
      setPhase('live');
    } catch (err) {
      setError(cameraErrorMessage(err));
      setPhase('off');
    }
  }

  useEffect(() => {
    void startCamera();
    return stopCamera;
    // Kamera dinyalakan sekali saat layar dibuka (SDBM-UI-02: tanpa tombol tambahan).
  }, []);

  useEffect(() => {
    if (phase !== 'live') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;

    async function tick() {
      if (stopped) return;
      const el = video.current;
      const dec = decoderRef.current;
      if (!pausedRef.current && el && dec) {
        const width = el.videoWidth || 640;
        const height = el.videoHeight || 480;
        const side = Math.round(Math.min(width, height) * CROP);
        canvas.current ??= document.createElement('canvas');
        const c = canvas.current;
        c.width = Math.min(side, DECODE_SIZE);
        c.height = c.width;
        c.getContext('2d', { willReadFrequently: true })?.drawImage(
          el,
          Math.round((width - side) / 2),
          Math.round((height - side) / 2),
          side,
          side,
          0,
          0,
          c.width,
          c.height,
        );
        const text = await dec.decode(c).catch(() => null);
        const now = Date.now();
        if (text && !pausedRef.current && !(last.current?.text === text && now - last.current.at < REPEAT_IGNORE_MS)) {
          last.current = { text, at: now };
          onCodeRef.current(text);
        } else if (text && last.current?.text === text) {
          last.current = { text, at: now }; // kartu masih ditahan: perpanjang jeda
        }
      }
      if (!stopped) timer = setTimeout(tick, SCAN_INTERVAL_MS);
    }

    timer = setTimeout(tick, SCAN_INTERVAL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [phase]);

  const live = phase === 'live';

  return (
    <div className="flex flex-col gap-3">
      <div
        role="region"
        aria-label="Kotak kamera pemindai"
        className="relative h-[62vh] min-h-80 w-full overflow-hidden rounded-xl border-2 border-primary-soft bg-surface"
      >
        <video
          ref={video}
          muted
          playsInline
          autoPlay
          aria-label="Gambar kamera belakang"
          className={`absolute inset-0 h-full w-full object-cover ${live ? '' : 'invisible'}`}
        />
        {!live && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-text-muted">
            <Icon name="camera" className="h-12 w-12" />
            <p>{phase === 'starting' ? 'Menyalakan kamera…' : 'Kamera belum menyala'}</p>
          </div>
        )}
        <div
          data-testid="bingkai-persegi"
          aria-hidden="true"
          className="guide-square pointer-events-none absolute left-1/2 top-1/2 aspect-square h-auto w-[min(70%,max(43.4vh,14rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border-4 border-dashed border-accent outline outline-2 outline-background"
        />
        {live && (
          <p className="absolute inset-x-0 bottom-0 bg-background p-3 text-center font-semibold">
            {paused ? 'Pemindaian dijeda' : 'Arahkan kartu ke dalam kotak, jarak 10–30 cm'}
          </p>
        )}
      </div>
      {error && (
        <div className="flex flex-col items-start gap-3">
          <StatusMessage variant="danger">{error}</StatusMessage>
          <Button onClick={startCamera}>
            <Icon name="camera" className="h-5 w-5" />
            Nyalakan kamera
          </Button>
        </div>
      )}
    </div>
  );
}
