// S03 Absensi Guru (F-10 online, F-11 tanpa internet; SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01,
// SDBM-UI-02, SDBM-UI-03). Alur ≤ 3 langkah dari S02: "Absen Masuk" → lokasi dibaca otomatis →
// kamera menyala otomatis bila lokasi valid → "Ambil Foto". Online: server (API-29) memeriksa dan
// menyimpan. Tanpa internet: wajah dicek di HP lalu absen masuk antrean (OfflineCheckIn).
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { Button, ButtonLink } from '../components/Button';
import { FaceCapture } from '../components/FaceCapture';
import { StatusMessage } from '../components/StatusMessage';
import { homePathFor } from '../layout/navigation';
import { formatTime } from '../lib/format';
import { STATUS_LABELS, type TodayWithNonce } from '../lib/teacher';
import { useApiResource } from '../lib/useApiResource';
import { useOnline } from '../offline/useOnline';
import { eventId, LocationStep, useSchoolLocation } from './checkinLocation';
import { OfflineCheckIn } from './OfflineCheckIn';

function OnlineCheckIn({ onOffline }: { onOffline: () => void }) {
  const { request, user } = useAuth();
  const home = homePathFor(user?.role ?? 'guru');
  const [reload, setReload] = useState(0);
  const today = useApiResource<TodayWithNonce>('/teacher/attendance/today', reload, 'Gagal: Status absen tidak bisa dimuat');
  const [done, setDone] = useState<string | null>(null);
  const nonce = useRef<string | null>(null);
  const data = today.data;
  nonce.current = data?.nonce ?? nonce.current;
  const ready = data !== null && !data.checked_in && data.face_enrolled;
  const { location, locate } = useSchoolLocation(ready ? data.school : null);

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
    <>
      {today.error && !data && (
        <div className="flex flex-col items-start gap-3">
          <StatusMessage variant="danger">{today.error}</StatusMessage>
          <Button variant="secondary" onClick={onOffline}>
            Absen tanpa internet
          </Button>
        </div>
      )}
      {today.loading && !data && <p className="text-text-muted">Memuat…</p>}

      {done && (
        <div className="flex flex-col items-start gap-3">
          <StatusMessage variant="success">{done}</StatusMessage>
          <ButtonLink to={home}>Kembali ke Beranda</ButtonLink>
        </div>
      )}

      {!done && data?.checked_in && data.attendance && (
        <div className="flex flex-col items-start gap-3">
          <StatusMessage variant={data.attendance.status === 'hadir' ? 'success' : 'warning'}>
            {`Anda sudah absen masuk hari ini pukul ${formatTime(data.attendance.check_in_at, data.timezone)} (${STATUS_LABELS[data.attendance.status]})`}
          </StatusMessage>
          <ButtonLink to={home}>Kembali ke Beranda</ButtonLink>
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
          <LocationStep location={location} radius={data.school.radius_m} onRetry={locate} />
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
    </>
  );
}

export function TeacherCheckInPage() {
  const online = useOnline();
  // Sekali masuk mode tanpa internet, layar tetap di mode itu (hasil "tersimpan di HP" tidak hilang
  // saat koneksi kembali); antrean dikirim otomatis oleh OfflineProvider.
  const [offline, setOffline] = useState(!online);

  useEffect(() => {
    if (!online) setOffline(true);
  }, [online]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Absen Masuk</h1>
        </div>
        <p className="text-text-muted">Lokasi dicek dulu, lalu foto wajah. Foto tidak disimpan.</p>
      </header>
      {offline ? <OfflineCheckIn /> : <OnlineCheckIn onOffline={() => setOffline(true)} />}
    </div>
  );
}
