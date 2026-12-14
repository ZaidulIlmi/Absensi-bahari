// S02 Beranda Guru (F-10; SB9-F-01, SDBM-UI-02, SDBM-UI-03): status absen masuk hari ini dan
// tombol besar "Absen Masuk" (langkah 1 dari ≤ 3). Data dari API-23 /api/teacher/me.
// F-16 (SB9-F-10 sementara, D-50): posisi datang paling awal guru itu sendiri dan 5 siswa paling awal
// kelas walinya bulan ini (API-45). Nama guru lain tidak ditampilkan.
// D-58: Karyawan memakai beranda yang sama tanpa bagian kelas wali dan tanpa tombol Pindai Kartu.
import { useAuth } from '../auth/AuthProvider';
import { ButtonLink } from '../components/Button';
import { EarlyRankList } from '../components/EarlyRank';
import { StatusMessage } from '../components/StatusMessage';
import { EARLY_TYPE_NOUNS, earlyPath, earlySummary, myPositionText, type EarlyReport } from '../lib/earlyArrivals';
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

const MSG_EARLY = 'Gagal: Peringkat tidak bisa dimuat';

/** D-60: karyawan melihat posisinya di peringkat karyawan, guru di peringkat guru. */
function MyEarlyPosition({ type }: { type: 'teacher' | 'employee' }) {
  const early = useApiResource<EarlyReport>(earlyPath({ type }), 0, MSG_EARLY);
  const data = early.data;
  if (early.error) return <StatusMessage variant="danger">{early.error}</StatusMessage>;
  if (!data) return <p className="text-text-muted">Memuat peringkat…</p>;
  if (!data.me) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-lg font-semibold">{myPositionText(data.me, data.total_ranked, EARLY_TYPE_NOUNS[type])}</p>
      {data.me.present_days > 0 && <p className="text-text-muted">{earlySummary(data.me)}</p>}
      <p className="text-text-muted">{`Datang awal = absen paling lambat pukul ${hhmm(data.late_after)} ${timeZoneLabel(data.timezone)}.`}</p>
    </div>
  );
}

function ClassEarly({ id, name }: { id: number; name: string }) {
  const early = useApiResource<EarlyReport>(earlyPath({ type: 'student', classroomId: String(id), limit: 5 }), 0, MSG_EARLY);
  const data = early.data;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-bold">{`Kelas ${name}: 5 siswa paling awal`}</h3>
      {early.error && <StatusMessage variant="danger">{early.error}</StatusMessage>}
      {early.loading && !data && <p className="text-text-muted">Memuat peringkat…</p>}
      {data &&
        (data.items.length === 0 ? (
          <p className="text-text-muted">{`Kelas ${name}: belum ada siswa yang datang awal pada periode ini.`}</p>
        ) : (
          <EarlyRankList label={`Siswa paling awal kelas ${name}`} items={data.items} />
        ))}
    </div>
  );
}

export function TeacherHomePage() {
  const me = useApiResource<TeacherMe>('/teacher/me', 0, 'Gagal: Data beranda tidak bisa dimuat');
  const data = me.data;
  const { pack } = useOffline();
  const { user } = useAuth();
  const scansCards = user?.role !== 'karyawan';
  // F-11: tanpa internet (API-23 gagal) tetapi HP punya paket offline → tetap bisa absen.
  const offlineMode = !data && Boolean(me.error) && pack !== null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title">Beranda</h1>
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
          <section aria-labelledby="absen-hari-ini" className="flex flex-col items-start gap-3 rounded-xl border-2 border-primary bg-primary-soft p-4 sm:p-5">
            <h2 id="absen-hari-ini" className="text-2xl font-extrabold">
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
          {/* Tugas utama guru setiap pagi, jadi satu-satunya panel berbingkai biru tebal di Beranda. */}
          <section aria-labelledby="absen-hari-ini" className="flex flex-col gap-3 rounded-xl border-2 border-primary bg-primary-soft p-4 sm:p-5">
            <h2 id="absen-hari-ini" className="text-2xl font-extrabold">
              Absen masuk hari ini
            </h2>
            <TodayCard today={data.today} />
          </section>

          {data.teacher.face_enrolled && <OfflineStatusCard />}

          {scansCards && (
            <section aria-labelledby="kelas-wali" className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4">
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
          )}

          <section aria-labelledby="paling-awal" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4">
            <h2 id="paling-awal" className="text-xl font-bold">
              Datang paling awal bulan ini
            </h2>
            <MyEarlyPosition type={user?.role === 'karyawan' ? 'employee' : 'teacher'} />
            {data.homeroom_classes.map((c) => (
              <ClassEarly key={c.id} id={c.id} name={c.name} />
            ))}
            {data.homeroom_classes.length > 0 && (
              <p className="text-text-muted">Jam siswa = jam Anda memindai kartu di kelas, bukan jam siswa tiba di sekolah.</p>
            )}
          </section>

          <nav aria-label="Menu cepat" className={`grid gap-3 ${scansCards ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            {scansCards && (
              <ButtonLink to="/guru/pindai" variant="secondary">
                Pindai Kartu Siswa
              </ButtonLink>
            )}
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
