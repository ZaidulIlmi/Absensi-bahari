// Kenaikan kelas (API-47, Admin TU). Siswa aktif kelas asal tercentang semua; hapus centang siswa
// yang tinggal kelas. Tujuan: kelas lain, atau "Lulus" (siswa nonaktif, tanpa kelas).
// Urutan yang disarankan: mulai dari kelas tertinggi (6 lulus, lalu 5 → 6, dst.) agar kelas tujuan
// sudah kosong. Kelas tujuan yang masih berisi siswa aktif wajib dikonfirmasi.
import { useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { SelectField } from '../components/FormField';
import { CheckboxField } from '../components/MasterData';
import { StatusMessage } from '../components/StatusMessage';
import { messageOf } from '../lib/forms';
import { useApiResource } from '../lib/useApiResource';
import type { Classroom } from './ClassesSection';

interface StudentItem {
  id: number;
  nis: string;
  full_name: string;
}

interface PromoteResult {
  moved: number;
  graduated: boolean;
  target: { id: number; name: string } | null;
  remaining: number;
  message: string;
}

const GRADUATE = 'lulus';
const LOAD_ERROR = 'Gagal: Daftar siswa kelas ini tidak bisa dimuat';

interface Props {
  source: Classroom;
  classes: Classroom[];
  onDone: (message: string) => void;
  onCancel: () => void;
}

export function PromoteClass({ source, classes, onDone, onCancel }: Props) {
  const { request } = useAuth();
  const students = useApiResource<{ items: StudentItem[] }>(
    `/admin/students?classroom_id=${source.id}&is_active=true&limit=200`,
    0,
    LOAD_ERROR,
  );
  const items = useMemo(() => students.data?.items ?? [], [students.data]);
  const [unchecked, setUnchecked] = useState<Set<number>>(new Set());
  const [target, setTarget] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Kelas tujuan: tingkat di atasnya dulu (paling sering dipakai), lalu kelas lain.
  const nextGrade = String(Number(source.grade) + 1);
  const options = classes
    .filter((c) => c.id !== source.id)
    .sort((a, b) => Number(b.grade === nextGrade) - Number(a.grade === nextGrade) || a.name.localeCompare(b.name));
  const targetClass = options.find((c) => String(c.id) === target) ?? null;
  const occupied = targetClass?.active_student_count ?? 0;
  const selected = items.filter((s) => !unchecked.has(s.id));
  const graduate = target === GRADUATE;
  const ready = target !== '' && selected.length > 0 && (occupied === 0 || confirmed) && !saving;

  function toggle(id: number) {
    setUnchecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    setError(null);
    setSaving(true);
    try {
      const result = await request<PromoteResult>(`/admin/classes/${source.id}/promote`, {
        method: 'POST',
        body: {
          target_classroom_id: graduate ? null : Number(target),
          student_ids: selected.map((s) => s.id),
          confirm_nonempty: confirmed,
        },
      });
      onDone(result.message);
    } catch (err) {
      setError(messageOf(err, 'Gagal: Kenaikan kelas tidak bisa diproses'));
      setSaving(false);
    }
  }

  const title = `Kenaikan kelas ${source.name}`;
  return (
    <form
      aria-label={title}
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-xl border-2 border-primary bg-surface p-4"
    >
      <h3 className="text-xl font-bold">{title}</h3>
      <p className="text-text-muted">
        Pilih kelas tujuan, lalu hapus centang siswa yang tinggal kelas. Mulailah dari kelas tertinggi (kelas 6 lulus
        dulu, lalu kelas 5 naik ke 6, dan seterusnya) agar kelas tujuan sudah kosong.
      </p>
      {error && <StatusMessage variant="danger">{error}</StatusMessage>}

      <SelectField
        id={`naik-tujuan-${source.id}`}
        label="Kelas tujuan"
        value={target}
        onChange={(value) => {
          setTarget(value);
          setConfirmed(false);
        }}
      >
        <option value="">Pilih kelas tujuan</option>
        {options.map((c) => (
          <option key={c.id} value={String(c.id)}>
            {c.name} (kelas {c.grade}, {c.active_student_count} siswa aktif)
          </option>
        ))}
        <option value={GRADUATE}>Lulus (keluar dari sekolah)</option>
      </SelectField>

      {graduate && (
        <StatusMessage variant="warning">
          Siswa yang lulus menjadi nonaktif dan tidak lagi masuk kelas mana pun. Riwayat kehadirannya tetap tersimpan.
        </StatusMessage>
      )}
      {targetClass && occupied > 0 && (
        <div className="flex flex-col gap-2">
          <StatusMessage variant="warning">
            {`Kelas ${targetClass.name} masih berisi ${occupied} siswa aktif. Naikkan kelas itu dulu, atau centang di bawah bila memang ingin digabung.`}
          </StatusMessage>
          <CheckboxField label={`Tetap gabungkan ke kelas ${targetClass.name}`} checked={confirmed} onChange={setConfirmed} />
        </div>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">Siswa yang naik</legend>
        {students.error && <StatusMessage variant="danger">{students.error}</StatusMessage>}
        {students.loading && !students.data && <p className="text-text-muted">Memuat…</p>}
        {students.data && items.length === 0 && <p className="text-text-muted">Kelas ini tidak punya siswa aktif.</p>}
        {items.length > 0 && (
          <>
            <p aria-live="polite" className="text-text-muted">
              {`${selected.length} dari ${items.length} siswa dipilih`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setUnchecked(new Set())}>
                Pilih semua
              </Button>
              <Button variant="secondary" onClick={() => setUnchecked(new Set(items.map((s) => s.id)))}>
                Kosongkan pilihan
              </Button>
            </div>
            <ul className="grid grid-cols-1 gap-1 md:grid-cols-2">
              {items.map((s) => (
                <li key={s.id}>
                  <CheckboxField
                    label={`${s.full_name} (${s.nis})`}
                    checked={!unchecked.has(s.id)}
                    onChange={() => toggle(s.id)}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </fieldset>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={!ready}>
          {saving ? 'Memproses…' : 'Proses kenaikan kelas'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          Batal
        </Button>
      </div>
    </form>
  );
}
