// S03 Absensi Guru (F-10; SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01, SDBM-UI-02, SDBM-UI-03).
// Alur ≤ 3 langkah dari S02: "Absen Masuk" → lokasi dibaca otomatis → kamera menyala otomatis bila
// lokasi valid → "Ambil Foto". Jarak dihitung di perangkat untuk tampilan; server (API-29)
// menghitung ulang dan memutuskan. Nonce sekali pakai dari API-27. Hanya absen masuk.
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { Button, ButtonLink } from '../components/Button';
import { FaceCapture } from '../components/FaceCapture';
import { StatusMessage } from '../components/StatusMessage';
import { formatTime } from '../lib/format';
import { distanceM } from '../lib/geo';
import { STATUS_LABELS, type TodayWithNonce } from '../lib/teacher';
import { useApiResource } from '../lib/useApiResource';

type Location =
  | { phase: 'idle' | 'locating' }
  | { phase: 'error'; message: string }
  | { phase: 'ok'; latitude: number; longitude: number; accuracy: number; distance: number };

const GEO_ERRORS: Record<number, string> = {
  1: 'Gagal: Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini, lalu tekan "Ambil Lokasi Lagi".',
  2: 'Gagal: Lokasi tidak bisa dibaca. Pastikan GPS menyala, lalu coba lagi.',
  3: 'Gagal: Waktu mencari lokasi habis. Coba lagi di tempat terbuka.',
};

function eventId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function TeacherCheckInPage() {
  const { request } = useAuth();
  const [reload, setReload] = useState(0);
  const today = useApiResource<TodayWithNonce>('/teacher/attendance/today', reload, 'Gagal: Status absen tidak bisa dimuat');
  const [location, setLocation] = useState<Location>({ phase: 'idle' });
  const [done, setDone] = useState<string | null>(null);
  const nonce = useRef<string | null>(null);
  const data = today.data;
  nonce.current = data?.nonce ?? nonce.current;

  const ready = data !== null && !data.checked_in && data.face_enrolled;

  function locate() {
    if (!data) return;
    const { school } = data;
    if (!navigator.geolocation) {
      setLocation({ phase: 'error', message: 'Gagal: Peramban ini tidak mendukung lokasi.' });
      return;
    }
    setLocation({ phase: 'locating' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const accuracy = Math.round(coords.accuracy);
        const distance = distanceM(coords.latitude, coords.longitude, school.latitude, school.longitude);
        if (accuracy > school.max_accuracy_m) {
          setLocation({
            phase: 'error',
            message: `Gagal: Sinyal GPS kurang akurat (±${accuracy} m, batas ±${school.max_accuracy_m} m). Coba lagi di tempat terbuka.`,
          });
        } else if (distance > school.radius_m) {
          setLocation({
            phase: 'error',
            message: `Gagal: Anda berada di luar area ${school.name} (Radius > ${school.radius_m}m). Jarak Anda ${Math.round(distance)} m.`,
          });
        } else {
          setLocation({ phase: 'ok', latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, distance });
        }
      },
      (error) => setLocation({ phase: 'error', message: GEO_ERRORS[error.code] ?? GEO_ERRORS[2] }),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }

  // SB9-F-01: lokasi dibaca otomatis saat layar dibuka (tanpa tombol tambahan, SDBM-UI-02).
  useEffect(() => {
    if (ready && location.phase === 'idle') locate();
    // Hanya saat data hari ini pertama kali siap.
  }, [ready]);

  async function submit(photos: string[]): Promise<string> {
    if (location.phase !== 'ok') throw new ApiError(0, 'no_location', 'Gagal: Lokasi belum terbaca');
    try {
      const saved = await request<{ message: string }>('/teacher/attendance/check-in', {
        method: 'POST',
        body: {
          nonce: nonce.current,
          latitude: location.latitude,
          longitude: location.longitude,
          accuracy_m: Math.round(location.accuracy * 10) / 10,
          photo: photos[0],
          client_event_id: eventId(),
          captured_at: new Date().toISOString(),
        },
      });
      setDone(saved.message);
      return saved.message;
    } catch (err) {
      setReload((n) => n + 1); // nonce lama sudah terpakai; ambil yang baru untuk mencoba lagi
      throw err;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Absen Masuk</h1>
          <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent">S03</span>
        </div>
        <p className="text-text-muted">Lokasi dicek dulu, lalu foto wajah. Foto tidak disimpan.</p>
      </header>

      {today.error && !data && <StatusMessage variant="danger">{today.error}</StatusMessage>}
      {today.loading && !data && <p className="text-text-muted">Memuat…</p>}

      {done && (
        <div className="flex flex-col items-start gap-3">
          <StatusMessage variant="success">{done}</StatusMessage>
          <ButtonLink to="/guru">Kembali ke Beranda</ButtonLink>
        </div>
      )}

      {!done && data?.checked_in && data.attendance && (
        <div className="flex flex-col items-start gap-3">
          <StatusMessage variant={data.attendance.status === 'hadir' ? 'success' : 'warning'}>
            {`Anda sudah absen masuk hari ini pukul ${formatTime(data.attendance.check_in_at, data.timezone)} (${STATUS_LABELS[data.attendance.status]})`}
          </StatusMessage>
          <ButtonLink to="/guru">Kembali ke Beranda</ButtonLink>
        </div>
      )}

      {!done && data && !data.checked_in && !data.face_enrolled && (
        <div className="flex flex-col items-start gap-3">
          <StatusMessage variant="warning">Wajah belum direkam. Rekam wajah dulu sebelum absen masuk.</StatusMessage>
          <ButtonLink to="/guru/wajah">Rekam Wajah sekarang</ButtonLink>
        </div>
      )}

      {!done && ready && (
        <>
          <section aria-labelledby="langkah-lokasi" className="flex flex-col gap-3">
            <h2 id="langkah-lokasi" className="text-xl font-bold">
              1. Lokasi
            </h2>
            {location.phase === 'locating' && <p aria-live="polite">Mencari lokasi Anda…</p>}
            {location.phase === 'ok' && (
              <StatusMessage variant="success">
                {`Lokasi valid: ${Math.round(location.distance)} m dari sekolah (batas ${data.school.radius_m} m)`}
              </StatusMessage>
            )}
            {location.phase === 'error' && (
              <div className="flex flex-col items-start gap-3">
                <StatusMessage variant="danger">{location.message}</StatusMessage>
                <Button variant="secondary" onClick={locate}>
                  Ambil Lokasi Lagi
                </Button>
              </div>
            )}
          </section>

          {location.phase === 'ok' && (
            <section aria-labelledby="langkah-wajah" className="flex flex-col gap-3">
              <h2 id="langkah-wajah" className="text-xl font-bold">
                2. Foto wajah
              </h2>
              <FaceCapture onSubmit={submit} count={1} autoStart />
            </section>
          )}
        </>
      )}
    </div>
  );
}
