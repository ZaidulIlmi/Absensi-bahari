// S06 bagian Guru (F-05; SB9-F-06, SB9-F-09). API-04 daftar, API-05 tambah, API-06 ubah, API-07 hapus.
// Admin TU mengelola; Kepala Sekolah hanya melihat (Tabel 3.7 C300, D-27). Server tetap memeriksa
// hak akses dan keunikan NBM/username; formulir hanya memeriksa kolom wajib dan panjang kata sandi.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { DataTable, type Column } from '../components/DataTable';
import { DeleteDialog } from '../components/DeleteDialog';
import { FaceCapture } from '../components/FaceCapture';
import { FormField, INPUT_CLASS, SelectField } from '../components/FormField';
import { Icon } from '../components/icons';
import { ActiveBadge, CheckboxField, ReadOnlyNote, RowActions, WarningHint } from '../components/MasterData';
import { StatusMessage } from '../components/StatusMessage';
import { CHECK_FIELDS, fieldErrorFrom, messageOf, REQUIRED, type FieldErrors as Errors } from '../lib/forms';
import { useApiResource } from '../lib/useApiResource';

export interface Teacher {
  id: number;
  user_id: number;
  username: string;
  full_name: string;
  /** Guru, Kepala Sekolah, atau Karyawan (D-58): semuanya punya NBM dan absen masuk. */
  role: StaffRole;
  nip: string;
  is_active: boolean;
  face_enrolled: boolean;
  face_enrolled_at: string | null;
  homeroom_classes: { id: number; name: string }[];
  created_at: string;
}

export type StaffRole = 'guru' | 'kepsek' | 'karyawan';
export const STAFF_ROLE_LABELS: Record<StaffRole, string> = { guru: 'Guru', kepsek: 'Kepala Sekolah', karyawan: 'Karyawan' };

interface TeacherList {
  items: Teacher[];
  total: number;
}

type Field = 'full_name' | 'nip' | 'username' | 'password' | 'role';
type FieldErrors = Errors<Field>;

interface FormValues {
  full_name: string;
  nip: string;
  username: string;
  password: string;
  role: StaffRole;
  is_active: boolean;
}

type Mode = { kind: 'closed' } | { kind: 'create' } | { kind: 'edit'; teacher: Teacher };

const MIN_PASSWORD = 8; // backend MIN_PASSWORD_LENGTH (F-03)
const MAX_PASSWORD = 128;
const BLOCKED_DELETE = new Set(['teacher_is_homeroom', 'teacher_has_history']);
const FIELDS: Field[] = ['full_name', 'nip', 'username', 'password', 'role'];

const LOAD_ERROR = 'Gagal: Daftar guru tidak bisa dimuat';
const EMPTY: FormValues = { full_name: '', nip: '', username: '', password: '', role: 'guru', is_active: true };

function listPath(q: string, status: string): string {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (status) params.set('is_active', status);
  const query = params.toString();
  return query ? `/admin/teachers?${query}` : '/admin/teachers';
}

function validate(values: FormValues, creating: boolean): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.full_name.trim()) errors.full_name = REQUIRED;
  if (!values.nip.trim()) errors.nip = REQUIRED;
  if (creating && !values.username.trim()) errors.username = REQUIRED;
  if (creating && !values.password) errors.password = REQUIRED;
  else if (values.password && values.password.length < MIN_PASSWORD) {
    errors.password = `Kata sandi minimal ${MIN_PASSWORD} karakter`;
  } else if (values.password.length > MAX_PASSWORD) {
    errors.password = `Kata sandi maksimal ${MAX_PASSWORD} karakter`;
  }
  return errors;
}

/** API-06: kirim hanya kolom yang berubah. */
function changesOf(teacher: Teacher, values: FormValues): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (values.full_name.trim() !== teacher.full_name) body.full_name = values.full_name.trim();
  if (values.nip.trim() !== teacher.nip) body.nip = values.nip.trim();
  if (values.is_active !== teacher.is_active) body.is_active = values.is_active;
  if (values.role !== teacher.role) body.role = values.role;
  if (values.password) body.password = values.password;
  return body;
}

interface TeacherFormProps {
  mode: Exclude<Mode, { kind: 'closed' }>;
  onSaved: (message: string) => void;
  onCancel: () => void;
}

function TeacherForm({ mode, onSaved, onCancel }: TeacherFormProps) {
  const { request } = useAuth();
  const creating = mode.kind === 'create';
  const original = mode.kind === 'edit' ? mode.teacher : null;
  const [values, setValues] = useState<FormValues>(
    original
      ? { ...EMPTY, full_name: original.full_name, nip: original.nip, role: original.role, is_active: original.is_active }
      : EMPTY,
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const firstInput = useRef<HTMLInputElement>(null);
  const title = creating ? 'Tambah guru atau karyawan' : `Ubah data ${original?.role === 'karyawan' ? 'karyawan' : 'guru'}`;

  useEffect(() => {
    firstInput.current?.focus();
  }, []);

  const set = (key: Field) => (value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(values, creating);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFormError(CHECK_FIELDS);
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      if (original) {
        const body = changesOf(original, values);
        if (Object.keys(body).length === 0) {
          onSaved('');
          return;
        }
        const saved = await request<Teacher>(`/admin/teachers/${original.id}`, { method: 'PATCH', body });
        onSaved(`Berhasil: Data guru ${saved.full_name} disimpan`);
      } else {
        const saved = await request<Teacher>('/admin/teachers', {
          method: 'POST',
          body: {
            full_name: values.full_name.trim(),
            nip: values.nip.trim(),
            username: values.username.trim(),
            password: values.password,
            role: values.role,
          },
        });
        onSaved(`Berhasil: ${STAFF_ROLE_LABELS[saved.role] ?? 'Guru'} ${saved.full_name} ditambahkan`);
      }
    } catch (err) {
      // C200 UC-06: simpan dibatalkan, formulir tetap terisi, kolom yang bermasalah ditandai.
      setFormError(messageOf(err, 'Gagal: Data guru tidak bisa disimpan'));
      setErrors(fieldErrorFrom(err, FIELDS));
      setSaving(false);
    }
  }

  return (
    <form
      aria-label={title}
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-xl border-2 border-primary bg-surface p-4"
    >
      <h2 className="text-xl font-bold">{title}</h2>
      {original && (
        <p>
          <span className="text-text-muted">Username:</span> <span className="font-semibold">{original.username}</span>{' '}
          <span className="text-text-muted">(tidak bisa diubah)</span>
        </p>
      )}
      {formError && <StatusMessage variant="danger">{formError}</StatusMessage>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FormField
          ref={firstInput}
          id="guru-nama"
          label="Nama lengkap"
          autoComplete="off"
          maxLength={120}
          value={values.full_name}
          onChange={set('full_name')}
          error={errors.full_name}
        />
        <FormField
          id="guru-nip"
          label="NBM"
          autoComplete="off"
          inputMode="numeric"
          maxLength={40}
          value={values.nip}
          onChange={set('nip')}
          error={errors.nip}
          hint="Nomor Baku Muhammadiyah. Bisa dipakai untuk masuk selain username."
        />
        <SelectField
          id="guru-peran"
          label="Peran"
          value={values.role}
          onChange={(value) => {
            setValues((v) => ({ ...v, role: value as StaffRole }));
            setErrors((e) => ({ ...e, role: undefined }));
          }}
          error={errors.role}
          hint="Kepala Sekolah melihat dashboard dan laporan, dan juga absen masuk. Karyawan absen masuk seperti guru, tetapi tidak memindai kartu siswa dan tidak bisa menjadi wali kelas."
        >
          <option value="guru">Guru</option>
          <option value="kepsek">Kepala Sekolah</option>
          <option value="karyawan">Karyawan</option>
        </SelectField>
        {creating && (
          <FormField
            id="guru-username"
            label="Username"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={80}
            value={values.username}
            onChange={set('username')}
            error={errors.username}
            hint="Huruf, angka, titik, garis bawah, atau tanda minus. Tidak bisa diubah setelah disimpan."
          />
        )}
        <FormField
          id="guru-sandi"
          label={creating ? 'Kata sandi awal' : 'Kata sandi baru (kosongkan bila tidak diganti)'}
          type="password"
          autoComplete="new-password"
          maxLength={MAX_PASSWORD}
          value={values.password}
          onChange={set('password')}
          error={errors.password}
          hint={`Minimal ${MIN_PASSWORD} karakter. Berikan kepada guru; guru bisa menggantinya di Akun Saya.`}
        />
      </div>
      {original && (
        <CheckboxField
          label="Akun aktif"
          checked={values.is_active}
          onChange={(checked) => setValues((v) => ({ ...v, is_active: checked }))}
        />
      )}
      {original && !values.is_active && original.is_active && (
        <WarningHint>guru yang dinonaktifkan tidak bisa masuk sampai diaktifkan lagi.</WarningHint>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? 'Menyimpan…' : 'Simpan'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          Batal
        </Button>
      </div>
    </form>
  );
}

interface RowHandlers {
  onEdit: (t: Teacher) => void;
  onDelete: (t: Teacher) => void;
  /** F-09: rekam (API-08) dan reset (API-09) wajah oleh Admin TU. */
  onFace: (t: Teacher) => void;
  onResetFace: (t: Teacher) => void;
}

function columnsFor(canEdit: boolean, { onEdit, onDelete, onFace, onResetFace }: RowHandlers) {
  const columns: Column<Teacher>[] = [
    {
      key: 'full_name',
      header: 'Nama',
      render: (t) => (
        <div className="min-w-40">
          <p className="font-semibold">{t.full_name}</p>
          <p className="text-text-muted">{t.username}</p>
          {t.role === 'kepsek' && (
            <span className="mt-1 inline-block rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent">
              Kepala Sekolah
            </span>
          )}
          {t.role === 'karyawan' && (
            <span className="mt-1 inline-block rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary">
              Karyawan
            </span>
          )}
        </div>
      ),
    },
    { key: 'nip', header: 'NBM', render: (t) => <span className="whitespace-nowrap">{t.nip}</span> },
    {
      key: 'homeroom',
      header: 'Wali kelas',
      render: (t) =>
        t.homeroom_classes.length > 0 ? (
          t.homeroom_classes.map((c) => c.name).join(', ')
        ) : (
          <span className="text-text-muted">Bukan wali kelas</span>
        ),
    },
    {
      key: 'face',
      header: 'Wajah',
      render: (t) => (
        <div className="flex flex-col items-start gap-2">
          {t.face_enrolled ? (
            <span className="inline-flex items-center gap-1 whitespace-nowrap text-success">
              <Icon name="success" className="h-5 w-5 shrink-0" />
              Sudah direkam
            </span>
          ) : (
            <span className="whitespace-nowrap text-text-muted">Belum direkam</span>
          )}
          {canEdit && (
            <div className="flex gap-2">
              <Button variant="secondary" aria-label={`Rekam wajah ${t.full_name}`} onClick={() => onFace(t)}>
                Rekam
              </Button>
              {t.face_enrolled && (
                <Button variant="danger" aria-label={`Reset wajah ${t.full_name}`} onClick={() => onResetFace(t)}>
                  Reset
                </Button>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (t) => <ActiveBadge active={t.is_active} />,
    },
  ];
  if (canEdit) {
    columns.push({
      key: 'actions',
      header: 'Aksi',
      render: (t) => <RowActions label={t.full_name} onEdit={() => onEdit(t)} onDelete={() => onDelete(t)} />,
    });
  }
  return columns;
}

export function TeachersSection() {
  const { user, request } = useAuth();
  const canEdit = user?.role === 'admin';
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [path, setPath] = useState(listPath('', ''));
  const [reload, setReload] = useState(0);
  const { data, loading, error: loadError } = useApiResource<TeacherList>(path, reload, LOAD_ERROR);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [deleting, setDeleting] = useState<Teacher | null>(null);
  const [facing, setFacing] = useState<Teacher | null>(null);
  const [resetting, setResetting] = useState<Teacher | null>(null);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPath(listPath(q, status));
    setReload((n) => n + 1);
  }

  function finish(message: string) {
    setMode({ kind: 'closed' });
    setDeleting(null);
    setResetting(null);
    setNotice(message || null);
    setReload((n) => n + 1);
  }

  function open(next: Mode) {
    setNotice(null);
    setDeleting(null);
    setFacing(null);
    setResetting(null);
    setMode(next);
  }

  /** Tutup panel lain lalu buka satu panel aksi baris (hapus, rekam wajah, reset wajah). */
  function only(action: () => void) {
    setNotice(null);
    setMode({ kind: 'closed' });
    setDeleting(null);
    setFacing(null);
    setResetting(null);
    action();
  }

  async function enrollFace(t: Teacher, photos: string[]): Promise<string> {
    await request(`/admin/teachers/${t.id}/face`, { method: 'POST', body: { photos } });
    setReload((n) => n + 1);
    return `Berhasil: Data wajah ${t.full_name} tersimpan`;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <form
          role="search"
          aria-label="Cari guru"
          onSubmit={search}
          className="flex flex-1 flex-wrap items-end gap-3"
        >
          <div className="flex min-w-56 flex-1 flex-col gap-1">
            <label htmlFor="guru-cari" className="font-semibold">
              Cari nama, username, atau NBM
            </label>
            <input
              id="guru-cari"
              type="search"
              maxLength={80}
              className={INPUT_CLASS}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="guru-status" className="font-semibold">
              Status akun
            </label>
            <select id="guru-status" className={INPUT_CLASS} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Semua</option>
              <option value="true">Aktif</option>
              <option value="false">Nonaktif</option>
            </select>
          </div>
          <Button type="submit" variant="secondary">
            Cari
          </Button>
        </form>
        {canEdit && mode.kind === 'closed' && <Button onClick={() => open({ kind: 'create' })}>Tambah guru atau karyawan</Button>}
      </div>

      {!canEdit && <ReadOnlyNote what="guru" />}

      {notice && <StatusMessage variant="success">{notice}</StatusMessage>}

      {mode.kind !== 'closed' && (
        <TeacherForm
          key={mode.kind === 'edit' ? mode.teacher.id : 'baru'}
          mode={mode}
          onSaved={finish}
          onCancel={() => setMode({ kind: 'closed' })}
        />
      )}

      {deleting && (
        <DeleteDialog
          title={`Hapus guru ${deleting.full_name}?`}
          description="Akun dan data wajah guru ini dihapus permanen. Guru yang masih menjadi wali kelas atau sudah punya riwayat absen tidak bisa dihapus; nonaktifkan saja."
          onConfirm={async () =>
            (await request<{ message: string }>(`/admin/teachers/${deleting.id}`, { method: 'DELETE' })).message
          }
          fallback={
            deleting.is_active
              ? {
                  codes: BLOCKED_DELETE,
                  label: 'Nonaktifkan saja',
                  run: async () => {
                    await request(`/admin/teachers/${deleting.id}`, { method: 'PATCH', body: { is_active: false } });
                    return `Berhasil: ${deleting.full_name} dinonaktifkan`;
                  },
                }
              : undefined
          }
          onDone={finish}
          onCancel={() => setDeleting(null)}
        />
      )}

      {facing && (
        <section
          aria-label={`Rekam wajah ${facing.full_name}`}
          className="flex flex-col gap-4 rounded-xl border-2 border-primary bg-surface p-4"
        >
          <h2 className="text-xl font-bold">Rekam wajah {facing.full_name}</h2>
          <p className="text-text-muted">
            Minta guru duduk di depan kamera komputer. Wajah yang sudah terdaftar untuk guru lain akan ditolak.
          </p>
          <FaceCapture key={facing.id} onSubmit={(photos) => enrollFace(facing, photos)} />
          <div>
            <Button variant="secondary" onClick={() => setFacing(null)}>
              Tutup
            </Button>
          </div>
        </section>
      )}

      {resetting && (
        <DeleteDialog
          title={`Reset data wajah ${resetting.full_name}?`}
          description="Semua sampel wajah guru ini dihapus. Guru tidak bisa absen masuk sampai wajahnya direkam ulang."
          onConfirm={async () =>
            (await request<{ message: string }>(`/admin/teachers/${resetting.id}/face`, { method: 'DELETE' })).message
          }
          onDone={finish}
          onCancel={() => setResetting(null)}
        />
      )}

      {loadError && <StatusMessage variant="danger">{loadError}</StatusMessage>}

      <p aria-live="polite" className="sr-only">
        {loading ? 'Memuat daftar guru…' : ''}
      </p>

      <DataTable
        caption={`Daftar guru, urut nama (${data?.total ?? 0} guru)`}
        columns={columnsFor(canEdit, {
          onEdit: (t) => open({ kind: 'edit', teacher: t }),
          onDelete: (t) => only(() => setDeleting(t)),
          onFace: (t) => only(() => setFacing(t)),
          onResetFace: (t) => only(() => setResetting(t)),
        })}
        rows={data?.items ?? []}
        rowKey={(t) => t.id}
        emptyText={loading ? 'Memuat…' : 'Belum ada guru yang cocok'}
      />
    </div>
  );
}
