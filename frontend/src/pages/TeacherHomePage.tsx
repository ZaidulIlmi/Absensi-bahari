// S02 Beranda Guru (F-10; SB9-F-01, SDBM-UI-02, SDBM-UI-03): status absen masuk hari ini dan
// tombol besar "Absen Masuk" (langkah 1 dari ≤ 3). Data dari API-23 /api/teacher/me.
import { ButtonLink } from '../components/Button';
import { StatusMessage } from '../components/StatusMessage';
import { formatLongDate, formatTime, hhmm, timeZoneLabel } from '../lib/format';
import { STATUS_LABELS, type TeacherMe, type Today } from '../lib/teacher';
import { useApiResource } from '../lib/useApiResource';
import { useOffline } from '../offline/OfflineProvider';
import { OfflineStatusCard } from '../offline/OfflineStatusCard';

function TodayCard({ today }: { today: Today }) {
  const zone = timeZoneLabel(today.timezone);
  if (today.attendance) {
    const time = formatTime(today.attendance.check_in_at, today.timezone);
    const label = STATUS_LABELS[today.attendance.status];
    return (
      <StatusMessage variant={today.attendance.status === 'hadir' ? 'success' : 'warning'}>
        {`Sudah absen masuk pukul ${time} (${label})`}
      </StatusMessage>
    );
  }
  if (!today.face_enrolled) {
    return (
      <div className="flex flex-col items-start gap-3">
        <StatusMessage variant="warning">Wajah belum direkam. Rekam wajah dulu sebelum absen masuk.</StatusMessage>
        <ButtonLink to="/guru/wajah">Rekam Wajah sekarang</ButtonLink>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-lg font-semibold">Belum absen masuk hari ini.</p>
      <ButtonLink to="/guru/absen" className="w-full py-3 text-xl sm:w-auto">
        Absen Masuk
      </ButtonLink>
      <p className="text-text-muted">
        Absen dibuka {hhmm(today.checkin_start)}–{hhmm(today.checkin_end)} {zone}, terlambat setelah{' '}
        {hhmm(today.late_after)}.
      </p>
    </div>
  );
}

export function TeacherHomePage() {
  const me = useApiResource<TeacherMe>('/teacher/me', 0, 'Gagal: Data beranda tidak bisa dimuat');
  const data = me.data;
  const { pack } = useOffline();
  // F-11: tanpa internet (API-23 gagal) tetapi HP punya paket offline → tetap bisa absen.
  const offlineMode = !data && Boolean(me.error) && pack !== null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Beranda</h1>
          <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent">S02</span>
        </div>
        {data && (
          <p className="text-text-muted">
            Selamat datang, <span className="font-semibold text-text">{data.teacher.full_name}</span> ·{' '}
            {formatLongDate(data.today.date)}
          </p>
        )}
      </header>

      {me.error && !offlineMode && <StatusMessage variant="danger">{me.error}</StatusMessage>}
      {offlineMode && (
        <>
          <section aria-labelledby="absen-hari-ini" className="flex flex-col items-start gap-3 rounded-xl border-2 border-primary-soft bg-surface p-4">
            <h2 id="absen-hari-ini" className="text-xl font-bold">
              Absen masuk hari ini
            </h2>
            <StatusMessage variant="warning">Tidak ada internet. Anda tetap bisa absen tanpa internet.</StatusMessage>
            <ButtonLink to="/guru/absen" className="w-full py-3 text-xl sm:w-auto">
              Absen Masuk
            </ButtonLink>
          </section>
          <OfflineStatusCard />
        </>
      )}
      {me.loading && !data && <p className="text-text-muted">Memuat…</p>}

      {data && (
        <>
          <section aria-labelledby="absen-hari-ini" className="flex flex-col gap-3 rounded-xl border-2 border-primary-soft bg-surface p-4">
            <h2 id="absen-hari-ini" className="text-xl font-bold">
              Absen masuk hari ini
            </h2>
            <TodayCard today={data.today} />
          </section>

          {data.teacher.face_enrolled && <OfflineStatusCard />}

          <section aria-labelledby="kelas-wali" className="flex flex-col gap-2 rounded-xl border-2 border-primary-soft bg-surface p-4">
            <h2 id="kelas-wali" className="text-xl font-bold">
              Kelas wali
            </h2>
            {data.homeroom_classes.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {data.homeroom_classes.map((c) => (
                  <li key={c.id} className="rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary">
                    {c.name}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-text-muted">Bukan wali kelas.</p>
            )}
          </section>

          <nav aria-label="Menu cepat" className="grid gap-3 sm:grid-cols-3">
            <ButtonLink to="/guru/pindai" variant="secondary">
              Pindai Kartu Siswa
            </ButtonLink>
            <ButtonLink to="/guru/riwayat" variant="secondary">
              Riwayat Saya
            </ButtonLink>
            <ButtonLink to="/guru/wajah" variant="secondary">
              Rekam Wajah
            </ButtonLink>
          </nav>
        </>
      )}
    </div>
  );
}
