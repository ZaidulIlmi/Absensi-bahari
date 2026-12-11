// S04 sesi pindai (F-12; SB9-F-03, SB9-NF-03, SB9-NF-07, SDBM-UI-03, SDBM-UI-04, C200 UC-03):
// - kamera belakang langsung menyala; kartu dicocokkan di HP lewat hash (bundel API-35), sehingga
//   nama, kelas, centang hijau, dan bunyi muncul seketika, juga tanpa internet;
// - setiap pindaian masuk antrean Dexie lalu dikirim (API-36) bila online; server mengecek ulang;
// - kode tidak terdaftar → alert merah (tidak dicatat); siswa sudah tercatat → nada peringatan;
// - ubah status manual (API-37), tutup sesi (API-38: yang belum dipindai jadi Alpa).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { Button, ButtonLink } from '../components/Button';
import { Icon } from '../components/icons';
import { QrScanner } from '../components/QrScanner';
import { StatusMessage, type StatusVariant } from '../components/StatusMessage';
import { formatLongDate, formatTime } from '../lib/format';
import {
  countStatuses,
  STUDENT_STATUSES,
  STUDENT_STATUS_LABELS,
  type BundleResponse,
  type RosterItem,
  type ScanResult,
  type StudentStatus,
} from '../lib/sessions';
import { offlineDb } from '../offline/db';
import { useOnline } from '../offline/useOnline';
import { findStudent, loadBundle, localStatus, saveBundle, type StoredBundle } from '../scan/bundle';
import { playFeedback } from '../scan/feedback';
import { enqueueScan, pendingScans, SCAN_RESULTS_EVENT, syncScans } from '../scan/scanQueue';
import { ScanHeader } from './ScanHeader';
import { eventId } from './checkinLocation';

const MSG_INVALID_CODE = 'Gagal: Kode barcode tidak valid atau tidak terdaftar'; // C200 Fitur 3
const MSG_NOT_SAVED = 'Gagal: Sesi ini belum tersimpan di HP. Buka sesi dari daftar kelas saat ada internet.';
const SYNC_EVERY_MS = 30_000;

type Statuses = Record<number, StudentStatus | null>;
interface Feedback {
  variant: StatusVariant;
  text: string;
}

const STATUS_TEXT: Record<StudentStatus, string> = {
  hadir: 'text-success',
  terlambat: 'text-warning',
  sakit: 'text-primary',
  izin: 'text-primary',
  alpa: 'text-danger',
};

export function ScanSession({ sessionId }: { sessionId: number }) {
  const { request, user } = useAuth();
  const online = useOnline();
  const [bundle, setBundle] = useState<StoredBundle | null>(null);
  const [statuses, setStatuses] = useState<Statuses>({});
  const [scannedAt, setScannedAt] = useState<Record<number, string>>({});
  const [pending, setPending] = useState<Set<number>>(new Set());
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [closing, setClosing] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const statusesRef = useRef<Statuses>({});
  const bundleRef = useRef<StoredBundle | null>(null);
  const events = useRef(new Map<string, number>()); // client_event_id → student_id
  const flushing = useRef(false);

  const updateStatuses = useCallback((change: (s: Statuses) => Statuses) => {
    statusesRef.current = change(statusesRef.current);
    setStatuses(statusesRef.current);
  }, []);

  /** Simpan status terbaru ke bundel di HP (dipakai bila halaman dibuka ulang tanpa internet). */
  const persist = useCallback(async () => {
    const current = bundleRef.current;
    if (!current) return;
    const next = { ...current, students: current.students.map((s) => ({ ...s, status: statusesRef.current[s.student_id] ?? null })) };
    bundleRef.current = next;
    await offlineDb.scanBundles.put(next).catch(() => undefined);
  }, []);

  const refreshPending = useCallback(async () => {
    const queued = await pendingScans(sessionId).catch(() => []);
    for (const q of queued) events.current.set(q.client_event_id, q.student_id);
    setPending(new Set(queued.map((q) => q.student_id)));
    return queued;
  }, [sessionId]);

  /** Tampilkan bundel + pindaian yang masih di antrean HP. */
  const apply = useCallback(
    async (stored: StoredBundle) => {
      bundleRef.current = stored;
      setBundle(stored);
      const next: Statuses = Object.fromEntries(stored.students.map((s) => [s.student_id, s.status]));
      const queued = await refreshPending();
      const times: Record<number, string> = {};
      for (const q of queued) {
        next[q.student_id] ??= localStatus(new Date(q.scanned_at), stored.student_late_after, stored.timezone);
        times[q.student_id] = q.scanned_at;
      }
      updateStatuses(() => next);
      setScannedAt((s) => ({ ...times, ...s }));
    },
    [refreshPending, updateStatuses],
  );

  const applyResults = useCallback(
    async (results: ScanResult[]) => {
      let changed = false;
      for (const r of results) {
        // Hanya pindaian sesi ini (hasil bisa datang dari pengiriman oleh OfflineProvider).
        const studentId = events.current.get(r.client_event_id);
        if (studentId === undefined) continue;
        events.current.delete(r.client_event_id);
        if (r.result === 'rejected') {
          const original = bundleRef.current?.students.find((s) => s.student_id === studentId)?.status ?? null;
          updateStatuses((s) => ({ ...s, [studentId]: original }));
          setFeedback({ variant: 'danger', text: r.message });
          playFeedback('error');
        } else if (r.attendance) {
          const status = r.attendance.status;
          updateStatuses((s) => ({ ...s, [studentId]: status }));
          changed = true;
        }
      }
      if (changed) await persist();
      await refreshPending();
    },
    [persist, refreshPending, updateStatuses],
  );

  /** Kirim antrean sesi ini (API-36). Tanpa internet: tidak melakukan apa-apa. */
  const flush = useCallback(async () => {
    if (!navigator.onLine || flushing.current) return;
    flushing.current = true;
    try {
      await syncScans(request, sessionId); // hasil diterapkan lewat SCAN_RESULTS_EVENT
    } catch {
      // Gagal sementara (mis. server sibuk): antrean tetap utuh, dicoba lagi nanti.
    } finally {
      flushing.current = false;
    }
  }, [applyResults, request, sessionId]);

  const load = useCallback(async () => {
    if (navigator.onLine && user) {
      try {
        await flush();
        const fresh = await request<BundleResponse>(`/student-sessions/${sessionId}/offline-bundle`);
        await apply(await saveBundle(fresh, user.id));
        setLoadError(null);
        return;
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 0)) {
          setLoadError(err instanceof ApiError ? err.message : 'Gagal: Sesi tidak bisa dimuat');
          return;
        }
      }
    }
    const local = await loadBundle(sessionId).catch(() => undefined);
    if (local && (!user || local.userId === user.id)) await apply(local);
    else setLoadError(MSG_NOT_SAVED);
  }, [apply, flush, request, sessionId, user]);

  useEffect(() => {
    void load();
    // Dimuat sekali per sesi; saat internet kembali antrean dikirim (efek di bawah).
  }, []);

  useEffect(() => {
    const onResults = (event: Event) => void applyResults((event as CustomEvent<ScanResult[]>).detail);
    window.addEventListener(SCAN_RESULTS_EVENT, onResults);
    return () => window.removeEventListener(SCAN_RESULTS_EVENT, onResults);
  }, [applyResults]);

  useEffect(() => {
    if (!online) return;
    void flush();
    const timer = setInterval(() => void flush(), SYNC_EVERY_MS);
    return () => clearInterval(timer);
  }, [online, flush]);

  const closed = bundle?.session.status === 'closed';
  const className = bundle?.session.classroom.name ?? '';

  async function onCode(text: string) {
    const current = bundleRef.current;
    if (!current || !user || current.session.status === 'closed') return;
    const student = await findStudent(current, text);
    if (!student) {
      playFeedback('error');
      setFeedback({ variant: 'danger', text: MSG_INVALID_CODE });
      return;
    }
    const existing = statusesRef.current[student.student_id];
    if (existing) {
      playFeedback('warning');
      setFeedback({ variant: 'warning', text: `Peringatan: ${student.full_name} sudah tercatat ${STUDENT_STATUS_LABELS[existing]}` });
      return;
    }
    const at = new Date();
    const status = localStatus(at, current.student_late_after, current.timezone);
    const event = {
      client_event_id: eventId(), // F-19: cadangan untuk Safari < 15.4
      sessionId,
      userId: user.id,
      student_id: student.student_id,
      qr_token: text,
      scanned_at: at.toISOString(),
      device_info: navigator.userAgent.slice(0, 255),
    };
    updateStatuses((s) => ({ ...s, [student.student_id]: status }));
    setScannedAt((s) => ({ ...s, [student.student_id]: event.scanned_at }));
    events.current.set(event.client_event_id, student.student_id);
    await enqueueScan(event);
    setPending((p) => new Set(p).add(student.student_id));
    playFeedback('success');
    const what = `${student.full_name} (${current.session.classroom.name}) tercatat ${STUDENT_STATUS_LABELS[status]} pukul ${formatTime(event.scanned_at, current.timezone)}`;
    if (navigator.onLine) {
      setFeedback({ variant: 'success', text: `Berhasil: ${what}` });
      void flush();
    } else {
      setFeedback({ variant: 'warning', text: `Tersimpan di HP: ${what}. Dikirim otomatis saat ada internet.` });
    }
  }

  async function changeStatus(studentId: number, status: StudentStatus) {
    const student = bundleRef.current?.students.find((s) => s.student_id === studentId);
    if (!student) return;
    setSaving(studentId);
    try {
      const row = await request<RosterItem>(`/student-sessions/${sessionId}/attendance/${studentId}`, {
        method: 'PATCH',
        body: { status },
      });
      updateStatuses((s) => ({ ...s, [studentId]: row.status }));
      await persist();
      setFeedback({ variant: 'success', text: `Status ${student.full_name} diubah menjadi ${STUDENT_STATUS_LABELS[status]}` });
    } catch (err) {
      setFeedback({ variant: 'danger', text: err instanceof ApiError ? err.message : 'Gagal: Status tidak bisa diubah' });
    } finally {
      setSaving(null);
    }
  }

  async function closeSession() {
    setClosing(true);
    try {
      await flush(); // pindaian yang masih di HP dikirim dulu agar tidak ikut ditandai Alpa
      const result = await request<{ auto_marked: number }>(`/student-sessions/${sessionId}/close`, { method: 'POST' });
      setConfirmClose(false);
      await load();
      setFeedback({ variant: 'success', text: `Sesi ditutup. ${result.auto_marked} siswa yang belum dipindai ditandai Alpa.` });
    } catch (err) {
      setFeedback({ variant: 'danger', text: err instanceof ApiError ? err.message : 'Gagal: Sesi tidak bisa ditutup' });
    } finally {
      setClosing(false);
    }
  }

  const students = useMemo(() => bundle?.students ?? [], [bundle]);
  const counts = useMemo(() => countStatuses(students.map((s) => statuses[s.student_id] ?? null)), [students, statuses]);
  const scanned = useMemo(
    () =>
      students
        .filter((s) => statuses[s.student_id] === 'hadir' || statuses[s.student_id] === 'terlambat')
        .sort((a, b) => (scannedAt[b.student_id] ?? '').localeCompare(scannedAt[a.student_id] ?? '') || a.full_name.localeCompare(b.full_name, 'id')),
    [students, statuses, scannedAt],
  );

  if (!bundle) {
    return (
      <div className="flex flex-col gap-6">
        <ScanHeader title="Pindai Kartu Siswa" />
        {loadError ? <StatusMessage variant="danger">{loadError}</StatusMessage> : <p className="text-text-muted">Memuat sesi…</p>}
        <ButtonLink to="/guru/pindai" variant="secondary" className="self-start">
          Kembali ke daftar kelas
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <ScanHeader title={`Pindai Kartu Siswa — ${className}`} />
        <p className="text-text-muted">
          {formatLongDate(bundle.session.date)} · dibuka oleh {bundle.session.opened_by}
        </p>
      </header>

      {!online && (
        <StatusMessage variant="warning">Tidak ada internet. Pindaian disimpan di HP dan dikirim otomatis saat ada internet.</StatusMessage>
      )}
      {loadError && <StatusMessage variant="danger">{loadError}</StatusMessage>}

      <ul aria-label="Ringkasan kehadiran" className="flex flex-wrap gap-2">
        {STUDENT_STATUSES.map((s) => (
          <li key={s} className={`rounded-full border-2 border-primary-soft bg-surface px-3 py-1 font-semibold ${STATUS_TEXT[s]}`}>
            {`${STUDENT_STATUS_LABELS[s]}: ${counts[s]}`}
          </li>
        ))}
        <li className="rounded-full border-2 border-primary-soft bg-surface px-3 py-1 font-semibold text-text-muted">{`Belum: ${counts.belum}`}</li>
      </ul>

      <div data-testid="umpan-balik" aria-live="polite">
        {feedback && <StatusMessage variant={feedback.variant}>{feedback.text}</StatusMessage>}
      </div>

      {closed ? (
        <StatusMessage variant="warning">
          {`Sesi ini sudah ditutup${bundle.session.closed_at ? ` pukul ${formatTime(bundle.session.closed_at, bundle.timezone)}` : ''}. Status siswa masih bisa diubah lewat daftar di bawah.`}
        </StatusMessage>
      ) : (
        <QrScanner onCode={(text) => void onCode(text)} paused={confirmClose || closing} />
      )}

      {pending.size > 0 && (
        <p className="flex items-center gap-2 font-semibold text-warning">
          <Icon name="warning" className="h-5 w-5" />
          {`${pending.size} pindaian menunggu internet`}
        </p>
      )}

      <section aria-labelledby="sudah-dipindai" className="flex flex-col gap-2">
        <h2 id="sudah-dipindai" className="text-xl font-bold">
          Sudah dipindai ({scanned.length})
        </h2>
        {scanned.length === 0 ? (
          <p className="text-text-muted">Belum ada kartu yang dipindai.</p>
        ) : (
          <ul aria-label="Sudah dipindai" className="flex flex-col gap-2">
            {scanned.map((s) => {
              const status = statuses[s.student_id] as StudentStatus;
              return (
                <li key={s.student_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-2 border-primary-soft bg-surface p-3">
                  <Icon name="success" className="h-5 w-5 text-success" />
                  <span className="font-semibold">{s.full_name}</span>
                  <span className={STATUS_TEXT[status]}>{STUDENT_STATUS_LABELS[status]}</span>
                  {scannedAt[s.student_id] && <span className="text-text-muted">{formatTime(scannedAt[s.student_id], bundle.timezone)}</span>}
                  {pending.has(s.student_id) && <span className="text-warning">menunggu internet</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="daftar-siswa" className="flex flex-col gap-2">
        <h2 id="daftar-siswa" className="text-xl font-bold">
          Daftar siswa ({students.length})
        </h2>
        <p className="text-text-muted">
          {online ? 'Siswa sakit, izin, atau lupa membawa kartu: ubah statusnya di sini.' : 'Ubah status manual butuh internet.'}
        </p>
        <ul className="flex flex-col gap-2">
          {students.map((s) => {
            const status = statuses[s.student_id] ?? null;
            return (
              <li key={s.student_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-primary-soft bg-surface p-3">
                <div className="flex flex-col">
                  <span className="font-semibold">{s.full_name}</span>
                  <span className="text-text-muted">NIS {s.nis}</span>
                </div>
                <select
                  aria-label={`Status ${s.full_name}`}
                  value={status ?? ''}
                  disabled={!online || saving === s.student_id || pending.has(s.student_id)}
                  onChange={(e) => void changeStatus(s.student_id, e.target.value as StudentStatus)}
                  className={`min-h-touch rounded-lg border-2 border-primary-soft bg-background px-3 font-semibold ${status ? STATUS_TEXT[status] : 'text-text-muted'}`}
                >
                  {status === null && (
                    <option value="" disabled>
                      Belum dipindai
                    </option>
                  )}
                  {STUDENT_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {STUDENT_STATUS_LABELS[value]}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="flex flex-wrap gap-3">
        {!closed && online && !confirmClose && (
          <Button variant="secondary" onClick={() => setConfirmClose(true)}>
            Tutup Sesi
          </Button>
        )}
        <ButtonLink to="/guru/pindai" variant="secondary">
          Kembali ke daftar kelas
        </ButtonLink>
      </div>

      {confirmClose && (
        <div role="dialog" aria-labelledby="judul-tutup" className="flex flex-col gap-4 rounded-xl border-2 border-warning bg-surface p-4">
          <h2 id="judul-tutup" className="text-xl font-bold">
            Tutup sesi kelas {className}?
          </h2>
          <p>
            {counts.belum > 0
              ? `${counts.belum} siswa belum dipindai akan ditandai Alpa. Pindaian tidak bisa dilanjutkan setelah sesi ditutup.`
              : 'Semua siswa sudah tercatat. Pindaian tidak bisa dilanjutkan setelah sesi ditutup.'}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void closeSession()} disabled={closing}>
              {closing ? 'Menutup…' : 'Ya, tutup sesi'}
            </Button>
            <Button variant="secondary" onClick={() => setConfirmClose(false)} disabled={closing}>
              Batal
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
