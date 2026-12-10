// S04 Pindai Kartu Siswa (F-12; SB9-F-03, SB9-C-02, SDBM-UI-02): langkah 1 pilih kelas (API-24),
// "Mulai Pindai" membuka sesi hari ini (API-33) lalu kamera langsung menyala (langkah 2).
// Guru pengganti boleh memilih kelas lain (C200 UC-03 "lintas kelas", D-46).
// Tanpa internet: sesi yang sudah diunduh hari ini bisa dilanjutkan (bundel di HP).
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { StatusMessage } from '../components/StatusMessage';
import { formatLongDate } from '../lib/format';
import type { SessionSummary, TeacherClass, TeacherClasses } from '../lib/sessions';
import { useApiResource } from '../lib/useApiResource';
import { offlineDb } from '../offline/db';
import { schoolDate, type StoredBundle } from '../scan/bundle';
import { unlockAudio } from '../scan/feedback';
import { ScanHeader } from './ScanHeader';
import { ScanSession } from './ScanSession';

function ClassCard({ item, busy, onStart, onView }: { item: TeacherClass; busy: boolean; onStart: () => void; onView: () => void }) {
  const closed = item.session?.status === 'closed';
  return (
    <article className="flex flex-col gap-3 rounded-xl border-2 border-primary-soft bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-bold">{item.name}</h2>
        {item.is_homeroom && <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent">Kelas wali</span>}
      </div>
      <p className="text-text-muted">
        <span>{item.student_count} siswa</span>
        {!item.is_homeroom && <span> · Wali kelas: {item.homeroom_teacher_name}</span>}
      </p>
      {item.session?.status === 'open' && <p className="font-semibold text-primary">Sesi hari ini sedang berjalan</p>}
      {closed && <p className="font-semibold text-text-muted">Sesi hari ini sudah ditutup</p>}
      {closed ? (
        <Button variant="secondary" onClick={onView} aria-label={`Lihat hasil ${item.name}`}>
          Lihat hasil
        </Button>
      ) : (
        <Button onClick={onStart} disabled={busy} aria-label={`Mulai Pindai ${item.name}`} className="py-3 text-lg">
          {item.session ? 'Lanjutkan Pindai' : 'Mulai Pindai'}
        </Button>
      )}
    </article>
  );
}

function ClassPicker() {
  const { request, user } = useAuth();
  const navigate = useNavigate();
  const classes = useApiResource<TeacherClasses>('/teacher/classes', 0, 'Gagal: Daftar kelas tidak bisa dimuat');
  const [saved, setSaved] = useState<StoredBundle[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!classes.error || !user) return;
    // Tanpa internet: sesi hari ini yang sudah tersimpan di HP.
    offlineDb.scanBundles
      .toArray()
      .then((rows) => {
        const now = new Date();
        setSaved(
          rows
            .filter((b) => b.userId === user.id && b.date === schoolDate(now, b.timezone) && b.session.status === 'open')
            .sort((a, b) => a.session.classroom.name.localeCompare(b.session.classroom.name, 'id')),
        );
      })
      .catch(() => setSaved([]));
  }, [classes.error, user]);

  const go = (id: number) => navigate(`/guru/pindai?sesi=${id}`);

  async function start(item: TeacherClass) {
    unlockAudio(); // sentuhan pertama: izinkan bunyi konfirmasi
    setBusy(true);
    setError(null);
    try {
      const session = await request<SessionSummary>('/student-sessions/open', { method: 'POST', body: { classroom_id: item.id } });
      go(session.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal: Sesi tidak bisa dibuka');
      setBusy(false);
    }
  }

  const offline = Boolean(classes.error) && !classes.data;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <ScanHeader title="Pindai Kartu Siswa" />
        {classes.data && <p className="text-text-muted">{formatLongDate(classes.data.date)} · pilih kelas yang akan dipindai</p>}
      </header>

      {error && <StatusMessage variant="danger">{error}</StatusMessage>}
      {classes.loading && !classes.data && <p className="text-text-muted">Memuat daftar kelas…</p>}

      {offline && (
        <section className="flex flex-col gap-3">
          <StatusMessage variant="warning">
            {saved.length > 0
              ? 'Tidak ada internet. Lanjutkan sesi yang sudah tersimpan di HP; pindaian dikirim otomatis saat ada internet.'
              : 'Tidak ada internet dan belum ada sesi hari ini yang tersimpan di HP. Buka sesi saat ada internet.'}
          </StatusMessage>
          {saved.map((b) => (
            <article key={b.sessionId} className="flex flex-col gap-3 rounded-xl border-2 border-primary-soft bg-surface p-4">
              <h2 className="text-xl font-bold">{b.session.classroom.name}</h2>
              <Button onClick={() => { unlockAudio(); go(b.sessionId); }} aria-label={`Lanjutkan pindai ${b.session.classroom.name}`}>
                Lanjutkan pindai
              </Button>
            </article>
          ))}
        </section>
      )}

      {classes.data && (
        <div className="grid gap-4 sm:grid-cols-2">
          {classes.data.items.map((item) => (
            <ClassCard key={item.id} item={item} busy={busy} onStart={() => void start(item)} onView={() => item.session && go(item.session.id)} />
          ))}
          {classes.data.items.length === 0 && <p className="text-text-muted">Belum ada kelas. Hubungi Admin TU.</p>}
        </div>
      )}
    </div>
  );
}

export function StudentScanPage() {
  const [params] = useSearchParams();
  const sessionId = Number(params.get('sesi'));
  return Number.isInteger(sessionId) && sessionId > 0 ? <ScanSession key={sessionId} sessionId={sessionId} /> : <ClassPicker />;
}
