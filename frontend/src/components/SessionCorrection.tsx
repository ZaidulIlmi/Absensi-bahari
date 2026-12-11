// F-14 (melanjutkan F-12): koreksi status siswa di satu tanggal sesi dari layar rekap.
// API-34 memuat daftar siswa sesi, API-37 mengubah status (Admin TU, Guru wali; Tabel 3.7).
// Setiap perubahan tercatat di log audit oleh server (SB9-NF-09).
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { shortDate } from '../lib/reports';
import { STUDENT_STATUS_LABELS, STUDENT_STATUSES, type RosterItem, type StudentStatus } from '../lib/sessions';
import { useApiResource } from '../lib/useApiResource';
import { Button } from './Button';
import { SelectField } from './FormField';
import { StatusMessage } from './StatusMessage';

interface SessionDetail {
  id: number;
  date: string;
  status: 'open' | 'closed';
  students: RosterItem[];
}

interface SessionCorrectionProps {
  sessionId: number;
  date: string;
  onChanged: () => void;
  onClose: () => void;
}

export function SessionCorrection({ sessionId, date, onChanged, onClose }: SessionCorrectionProps) {
  const { request } = useAuth();
  const detail = useApiResource<SessionDetail>(`/student-sessions/${sessionId}`, 0, 'Gagal: Daftar siswa sesi tidak bisa dimuat');
  // Status yang sudah diubah di panel ini; selebihnya dari API-34.
  const [changed, setChanged] = useState<Record<number, StudentStatus | null>>({});
  const [saving, setSaving] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ variant: 'success' | 'danger'; text: string } | null>(null);
  const titleId = `koreksi-${sessionId}`;
  const heading = useRef<HTMLHeadingElement>(null);

  // Panel muncul di bawah tabel: gulir ke panel dan pindahkan fokus ke judulnya.
  useEffect(() => {
    heading.current?.scrollIntoView?.({ block: 'start' });
    heading.current?.focus({ preventScroll: true });
  }, []);
  const label = shortDate(date);

  const statusOf = (student: RosterItem) =>
    student.student_id in changed ? changed[student.student_id] : student.status;

  async function change(student: RosterItem, status: StudentStatus) {
    const previous = statusOf(student);
    setChanged((s) => ({ ...s, [student.student_id]: status }));
    setSaving(student.student_id);
    setFeedback(null);
    try {
      const row = await request<RosterItem>(`/student-sessions/${sessionId}/attendance/${student.student_id}`, {
        method: 'PATCH',
        body: { status },
      });
      setChanged((s) => ({ ...s, [student.student_id]: row.status }));
      setFeedback({
        variant: 'success',
        text: `Berhasil: Status ${student.full_name} diubah menjadi ${STUDENT_STATUS_LABELS[status]}`,
      });
      onChanged();
    } catch (err) {
      setChanged((s) => ({ ...s, [student.student_id]: previous }));
      setFeedback({ variant: 'danger', text: err instanceof ApiError ? err.message : 'Gagal: Status tidak bisa diubah' });
    } finally {
      setSaving(null);
    }
  }

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-xl border-2 border-primary bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} ref={heading} tabIndex={-1} className="text-xl font-bold focus:outline-none">
          {`Koreksi status ${label}`}
        </h2>
        <Button variant="secondary" onClick={onClose}>
          Tutup koreksi
        </Button>
      </div>
      <p className="text-text-muted">Pilih status baru; perubahan langsung disimpan dan dicatat di log audit.</p>
      {feedback && <StatusMessage variant={feedback.variant}>{feedback.text}</StatusMessage>}
      {detail.error && <StatusMessage variant="danger">{detail.error}</StatusMessage>}
      {detail.loading && !detail.data && <p className="text-text-muted">Memuat daftar siswa…</p>}
      {detail.data && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {detail.data.students.map((student) => (
            <li key={student.student_id}>
              <SelectField
                id={`koreksi-${sessionId}-${student.student_id}`}
                label={`Status ${student.full_name}`}
                hint={`NIS ${student.nis}`}
                value={statusOf(student) ?? ''}
                disabled={saving !== null}
                onChange={(value) => void change(student, value as StudentStatus)}
              >
                {!statusOf(student) && <option value="">Belum dicatat</option>}
                {STUDENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STUDENT_STATUS_LABELS[s]}
                  </option>
                ))}
              </SelectField>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
