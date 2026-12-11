// Absen masuk tanpa internet (F-11; SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-05, D-45).
// Memakai paket offline di HP: jam dan tanggal dari jam perangkat (zona sekolah), lokasi seperti
// online, wajah dicek di HP (model ONNX yang sama dengan server), lalu absen masuk antrean dan dikirim
// otomatis saat online (API-30, server mengecek ulang semuanya). Pesan kuning = tersimpan sementara.
import { useEffect, useMemo, useState } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { ButtonLink } from '../components/Button';
import { FaceCapture } from '../components/FaceCapture';
import { StatusMessage } from '../components/StatusMessage';
import { formatLongDate, formatTime, hhmm, timeZoneLabel } from '../lib/format';
import type { SchoolPoint } from '../lib/teacher';
import { homePathFor } from '../layout/navigation';
import { FaceError } from '../ml/engine';
import { dataUrlToRgb, loadFaceEngine } from '../offline/browser';
import { offlineDb } from '../offline/db';
import { decryptSamples, schoolClock, type StoredPack } from '../offline/pack';
import { enqueue, type QueuedEvent } from '../offline/queue';
import { useOffline } from '../offline/OfflineProvider';
import { eventId, LocationStep, useSchoolLocation } from './checkinLocation';

const toMinutes = (hhmmText: string) => Number(hhmmText.slice(0, 2)) * 60 + Number(hhmmText.slice(3, 5));

type Blocker = { variant: 'danger' | 'warning'; text: string } | null;

function blocker(pack: StoredPack | null, queued: QueuedEvent | undefined, now: Date): Blocker {
  if (!pack) {
    return { variant: 'danger', text: 'Gagal: Belum ada data absen tanpa internet di HP ini. Buka aplikasi sekali saat ada internet.' };
  }
  const s = pack.settings;
  if (new Date(pack.expiresAt) < now) {
    return { variant: 'danger', text: 'Gagal: Data absen tanpa internet sudah kedaluwarsa. Buka aplikasi saat ada internet untuk memperbarui.' };
  }
  if (queued) {
    return {
      variant: 'warning',
      text: `Absen tanpa internet hari ini sudah tersimpan di HP pukul ${formatTime(queued.captured_at, s.timezone)} dan menunggu dikirim.`,
    };
  }
  const clock = schoolClock(now, s.timezone);
  if (clock.minutes < toMinutes(s.checkin_start) || clock.minutes > toMinutes(s.checkin_end)) {
    return { variant: 'danger', text: `Gagal: Absen masuk hanya pukul ${hhmm(s.checkin_start)}–${hhmm(s.checkin_end)} ${timeZoneLabel(s.timezone)}` };
  }
  if (!pack.nonces.some((n) => n.date === clock.date)) {
    return { variant: 'danger', text: 'Gagal: Data absen tanpa internet tidak mencakup hari ini. Buka aplikasi saat ada internet.' };
  }
  return null;
}

export function OfflineCheckIn() {
  const { user } = useAuth();
  const home = homePathFor(user?.role ?? 'guru');
  const offline = useOffline();
  const pack = offline.pack;
  const [queued, setQueued] = useState<QueuedEvent | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const now = useMemo(() => new Date(), []);
  const today = pack ? schoolClock(now, pack.settings.timezone).date : '';

  useEffect(() => {
    let alive = true;
    void (async () => {
      const event = today ? await offlineDb.queue.where('date').equals(today).first() : undefined;
      if (alive) {
        setQueued(event);
        setLoaded(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [today]);

  const block = loaded ? blocker(pack, queued, now) : null;
  const school: SchoolPoint | null =
    loaded && pack && !block
      ? {
          name: pack.settings.school_name,
          latitude: pack.settings.latitude,
          longitude: pack.settings.longitude,
          radius_m: pack.settings.radius_m,
          max_accuracy_m: pack.settings.max_accuracy_m,
        }
      : null;
  const { location, locate } = useSchoolLocation(done ? null : school);

  async function submit(photos: string[]): Promise<string> {
    if (!pack || location.phase !== 'ok') throw new ApiError(0, 'no_location', 'Gagal: Lokasi belum terbaca');
    const captured = new Date();
    const clock = schoolClock(captured, pack.settings.timezone);
    const nonce = pack.nonces.find((n) => n.date === clock.date);
    if (!nonce) throw new ApiError(0, 'no_nonce', 'Gagal: Data absen tanpa internet tidak mencakup hari ini.');
    try {
      const [image, engine, samples] = await Promise.all([dataUrlToRgb(photos[0]), loadFaceEngine(pack), decryptSamples(pack)]);
      const result = await engine.verify(image, samples, {
        liveness: pack.settings.liveness_threshold,
        face: pack.settings.face_threshold,
      });
      await enqueue({
        client_event_id: eventId(),
        teacherId: pack.teacherId,
        userId: pack.userId,
        date: clock.date,
        nonce: nonce.nonce,
        captured_at: captured.toISOString(),
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy_m: Math.round(location.accuracy * 10) / 10,
        embedding: result.embedding,
        liveness: result.liveness,
        device_info: navigator.userAgent.slice(0, 255),
      });
    } catch (error) {
      if (error instanceof FaceError) throw new ApiError(0, error.code, error.message);
      console.error('Pengenalan wajah di HP gagal', error);
      throw new ApiError(0, 'offline_engine', 'Gagal: Pengenalan wajah di HP tidak bisa dijalankan. Coba lagi.');
    }
    const message = `Tersimpan di HP pukul ${formatTime(captured.toISOString(), pack.settings.timezone)}. Absen akan dikirim otomatis saat ada internet.`;
    setDone(message);
    await offline.reload();
    void offline.sync();
    return message;
  }

  return (
    <div className="flex flex-col gap-6">
      <StatusMessage variant="warning">
        Tidak ada internet. Absen dicek di HP, disimpan sementara, lalu dikirim otomatis saat online.
      </StatusMessage>
      {pack && <p className="text-text-muted">Data absen tanpa internet berlaku sampai {formatLongDate(schoolClock(new Date(pack.expiresAt), pack.settings.timezone).date)}.</p>}

      {done && (
        <div className="flex flex-col items-start gap-3">
          <StatusMessage variant="warning">{done}</StatusMessage>
          <ButtonLink to={home}>Kembali ke Beranda</ButtonLink>
        </div>
      )}

      {!done && block && <StatusMessage variant={block.variant}>{block.text}</StatusMessage>}

      {!done && school && pack && (
        <>
          <LocationStep location={location} radius={school.radius_m} onRetry={locate} />
          {location.phase === 'ok' && (
            <section aria-labelledby="langkah-wajah-offline" className="flex flex-col gap-3">
              <h2 id="langkah-wajah-offline" className="text-xl font-bold">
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
