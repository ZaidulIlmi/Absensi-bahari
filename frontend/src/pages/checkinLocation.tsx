// Langkah "1. Lokasi" absen masuk (F-10 online, F-11 tanpa internet; SB9-F-01, SB9-NF-01).
// Lokasi dibaca otomatis sekali saat siap; jarak dihitung di perangkat untuk tampilan, server
// menghitung ulang. Kamera hanya dibuka bila lokasi valid (C200 UC-02 6b).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { StatusMessage } from '../components/StatusMessage';
import { distanceM } from '../lib/geo';
import type { SchoolPoint } from '../lib/teacher';

export type Location =
  | { phase: 'idle' | 'locating' }
  | { phase: 'error'; message: string }
  | { phase: 'ok'; latitude: number; longitude: number; accuracy: number; distance: number };

const GEO_ERRORS: Record<number, string> = {
  1: 'Gagal: Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini, lalu tekan "Ambil Lokasi Lagi".',
  2: 'Gagal: Lokasi tidak bisa dibaca. Pastikan GPS menyala, lalu coba lagi.',
  3: 'Gagal: Waktu mencari lokasi habis. Coba lagi di tempat terbuka.',
};

/** Baca lokasi sekali saat `school` tersedia; `locate` untuk mencoba lagi. */
export function useSchoolLocation(school: SchoolPoint | null) {
  const [location, setLocation] = useState<Location>({ phase: 'idle' });
  const started = useRef(false);

  const locate = useCallback(() => {
    if (!school) return;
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
  }, [school]);

  useEffect(() => {
    if (school && !started.current) {
      started.current = true;
      locate();
    }
  }, [school, locate]);

  return { location, locate };
}

export function LocationStep({ location, radius, onRetry }: { location: Location; radius: number; onRetry: () => void }) {
  return (
    <section aria-labelledby="langkah-lokasi" className="flex flex-col gap-3">
      <h2 id="langkah-lokasi" className="text-xl font-bold">
        1. Lokasi
      </h2>
      {location.phase === 'locating' && <p aria-live="polite">Mencari lokasi Anda…</p>}
      {location.phase === 'ok' && (
        <StatusMessage variant="success">{`Lokasi valid: ${Math.round(location.distance)} m dari sekolah (batas ${radius} m)`}</StatusMessage>
      )}
      {location.phase === 'error' && (
        <div className="flex flex-col items-start gap-3">
          <StatusMessage variant="danger">{location.message}</StatusMessage>
          <Button variant="secondary" onClick={onRetry}>
            Ambil Lokasi Lagi
          </Button>
        </div>
      )}
    </section>
  );
}

/** Id kejadian unik dari perangkat (kunci kiriman ulang di server). */
export function eventId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
