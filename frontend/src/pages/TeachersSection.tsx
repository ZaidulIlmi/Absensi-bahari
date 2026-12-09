// S06 bagian Guru (F-05; SB9-F-06, SB9-F-09). API-04 daftar, API-05 tambah, API-06 ubah, API-07 hapus.
// Admin TU mengelola; Kepala Sekolah hanya melihat (Tabel 3.7 C300, D-27). Server tetap memeriksa
// hak akses dan keunikan NIP/username; formulir hanya memeriksa kolom wajib dan panjang kata sandi.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { DataTable, type Column } from '../components/DataTable';
import { FormField, INPUT_CLASS } from '../components/FormField';
import { Icon } from '../components/icons';
import { StatusMessage } from '../components/StatusMessage';

export interface Teacher {
  id: number;
  user_id: number;
  username: string;
  full_name: string;
  nip: string;
  is_active: boolean;
  face_enrolled: boolean;
  face_enrolled_at: string | null;
  homeroom_classes: { id: number; name: string }[];
  created_at: string;
}

interface TeacherList {
  items: Teacher[];
  total: number;
}

type Field = 'full_name' | 'nip' | 'username' | 'password';
type FieldErrors = Partial<Record<Field, string>>;

interface FormValues {
  full_name: string;
  nip: string;
  username: string;
  password: string;
  is_active: boolean;
}

type Mode = { kind: 'closed' } | { kind: 'create' } | { kind: 'edit'; teacher: Teacher };

const MIN_PASSWORD = 8; // backend MIN_PASSWORD_LENGTH (F-03)
const MAX_PASSWORD = 128;
const REQUIRED = 'Kolom ini wajib diisi'; // C200 UC-06
const CHECK_FIELDS = 'Gagal: Periksa kembali kolom yang ditandai merah';
const BLOCKED_DELETE = new Set(['teacher_is_homeroom', 'teacher_has_history']);
const FIELDS: Field[] = ['full_name', 'nip', 'username', 'password'];

const EMPTY: FormValues = { full_name: '', nip: '', username: '', password: '', is_active: true };

function listPath(q: string, status: string): string {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (status) params.set('is_active', status);
  const query = params.toString();
  return query ? `/admin/teachers?${query}` : '/admin/teachers';
}

function withoutPrefix(message: string): string {
  return message.replace(/^Gagal:\s*/, '');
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
    original ? { ...EMPTY, full_name: original.full_name, nip: original.nip, is_active: original.is_active } : EMPTY,
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const firstInput = useRef<HTMLInputElement>(null);
  const title = creating ? 'Tambah guru' : 'Ubah data guru';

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
          },
        });
        onSaved(`Berhasil: Guru ${saved.full_name} ditambahkan`);
      }
    } catch (err) {
      // C200 UC-06: simpan dibatalkan, formulir tetap terisi, kolom yang bermasalah ditandai.
      const message = err instanceof ApiError ? err.message : 'Gagal: Data guru tidak bisa disimpan';
      setFormError(message);
      if (err instanceof ApiError && err.field && (FIELDS as string[]).includes(err.field)) {
        setErrors({ [err.field]: withoutPrefix(message) });
      }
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
          label="NIP"
          autoComplete="off"
          inputMode="numeric"
          maxLength={40}
          value={values.nip}
          onChange={set('nip')}
          error={errors.nip}
          hint="Guru bisa masuk dengan NIP atau username."
        />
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
        <label className="flex min-h-touch items-center gap-3 self-start font-semibold">
          <input
            type="checkbox"
            className="h-6 w-6 accent-primary"
            checked={values.is_active}
            onChange={(e) => setValues((v) => ({ ...v, is_active: e.target.checked }))}
          />
          Akun aktif
        </label>
      )}
      {original && !values.is_active && original.is_active && (
        // Petunjuk statis (bukan pesan status yang dibacakan): warna + ikon + teks, SDBM-UI-03.
        <p className="flex items-start gap-2">
          <Icon name="warning" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <span>
            <span className="font-semibold">Perhatian:</span> guru yang dinonaktifkan tidak bisa masuk sampai
            diaktifkan lagi.
          </span>
        </p>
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

interface DeleteDialogProps {
  teacher: Teacher;
  onDone: (message: string) => void;
  onCancel: () => void;
}

function DeleteDialog({ teacher, onDone, onCancel }: DeleteDialogProps) {
  const { request } = useAuth();
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      onDone(await action());
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'unknown', 'Gagal: Data guru tidak bisa dihapus'));
      setBusy(false);
    }
  }

  const remove = () =>
    run(async () => {
      const reply = await request<{ message: string }>(`/admin/teachers/${teacher.id}`, { method: 'DELETE' });
      return reply.message;
    });

  const deactivate = () =>
    run(async () => {
      await request<Teacher>(`/admin/teachers/${teacher.id}`, { method: 'PATCH', body: { is_active: false } });
      return `Berhasil: ${teacher.full_name} dinonaktifkan`;
    });

  const offerDeactivate = error && BLOCKED_DELETE.has(error.code) && teacher.is_active;

  return (
    <div
      role="alertdialog"
      aria-labelledby="hapus-guru-judul"
      aria-describedby="hapus-guru-isi"
      className="flex flex-col gap-4 rounded-xl border-2 border-danger bg-surface p-4"
    >
      <h2 id="hapus-guru-judul" ref={heading} tabIndex={-1} className="text-xl font-bold">
        Hapus guru {teacher.full_name}?
      </h2>
      <p id="hapus-guru-isi">
        Akun dan data wajah guru ini dihapus permanen. Guru yang masih menjadi wali kelas atau sudah punya riwayat
        absen tidak bisa dihapus; nonaktifkan saja.
      </p>
      {error && <StatusMessage variant="danger">{error.message}</StatusMessage>}
      <div className="flex flex-wrap gap-3">
        {offerDeactivate ? (
          <Button onClick={deactivate} disabled={busy}>
            Nonaktifkan saja
          </Button>
        ) : (
          <Button variant="danger" onClick={remove} disabled={busy || Boolean(error)}>
            <Icon name="danger" className="h-5 w-5" />
            Ya, hapus
          </Button>
        )}
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Batal
        </Button>
      </div>
    </div>
  );
}

function columnsFor(canEdit: boolean, onEdit: (t: Teacher) => void, onDelete: (t: Teacher) => void) {
  const columns: Column<Teacher>[] = [
    {
      key: 'full_name',
      header: 'Nama',
      render: (t) => (
        <div className="min-w-40">
          <p className="font-semibold">{t.full_name}</p>
          <p className="text-text-muted">{t.username}</p>
        </div>
      ),
    },
    { key: 'nip', header: 'NIP', render: (t) => <span className="whitespace-nowrap">{t.nip}</span> },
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
      render: (t) =>
        t.face_enrolled ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-success">
            <Icon name="success" className="h-5 w-5 shrink-0" />
            Sudah direkam
          </span>
        ) : (
          <span className="whitespace-nowrap text-text-muted">Belum direkam</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (t) =>
        t.is_active ? (
          <span className="rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary">Aktif</span>
        ) : (
          <span className="rounded-full border-2 border-text-muted px-3 py-1 font-semibold text-text-muted">
            Nonaktif
          </span>
        ),
    },
  ];
  if (canEdit) {
    columns.push({
      key: 'actions',
      header: 'Aksi',
      render: (t) => (
        <div className="flex gap-2">
          <Button variant="secondary" aria-label={`Ubah ${t.full_name}`} onClick={() => onEdit(t)}>
            Ubah
          </Button>
          <Button variant="danger" aria-label={`Hapus ${t.full_name}`} onClick={() => onDelete(t)}>
            Hapus
          </Button>
        </div>
      ),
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
  const [data, setData] = useState<TeacherList | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [deleting, setDeleting] = useState<Teacher | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    setLoading(true);
    request<TeacherList>(path)
      .then((result) => {
        if (id !== latest.current) return;
        setData(result);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (id !== latest.current) return;
        setLoadError(err instanceof ApiError ? err.message : 'Gagal: Daftar guru tidak bisa dimuat');
      })
      .finally(() => {
        if (id === latest.current) setLoading(false);
      });
  }, [path, reload, request]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPath(listPath(q, status));
    setReload((n) => n + 1);
  }

  function finish(message: string) {
    setMode({ kind: 'closed' });
    setDeleting(null);
    setNotice(message || null);
    setReload((n) => n + 1);
  }

  function open(next: Mode) {
    setNotice(null);
    setDeleting(null);
    setMode(next);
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
              Cari nama, username, atau NIP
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
        {canEdit && mode.kind === 'closed' && <Button onClick={() => open({ kind: 'create' })}>Tambah guru</Button>}
      </div>

      {!canEdit && (
        <p className="text-text-muted">Mode baca saja: hanya Admin TU yang bisa mengubah data guru.</p>
      )}

      {notice && <StatusMessage variant="success">{notice}</StatusMessage>}

      {mode.kind !== 'closed' && (
        <TeacherForm
          key={mode.kind === 'edit' ? mode.teacher.id : 'baru'}
          mode={mode}
          onSaved={finish}
          onCancel={() => setMode({ kind: 'closed' })}
        />
      )}

      {deleting && <DeleteDialog teacher={deleting} onDone={finish} onCancel={() => setDeleting(null)} />}

      {loadError && <StatusMessage variant="danger">{loadError}</StatusMessage>}

      <p aria-live="polite" className="sr-only">
        {loading ? 'Memuat daftar guru…' : ''}
      </p>

      <DataTable
        caption={`Daftar guru, urut nama (${data?.total ?? 0} guru)`}
        columns={columnsFor(
          canEdit,
          (t) => open({ kind: 'edit', teacher: t }),
          (t) => {
            setNotice(null);
            setMode({ kind: 'closed' });
            setDeleting(t);
          },
        )}
        rows={data?.items ?? []}
        rowKey={(t) => t.id}
        emptyText={loading ? 'Memuat…' : 'Belum ada guru yang cocok'}
      />
    </div>
  );
}
