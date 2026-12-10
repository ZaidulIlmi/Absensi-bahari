// S06 bagian Siswa (F-06; SB9-F-06, SB9-F-04, SB9-D-02). API-15 daftar (25 baris dari server),
// API-16 tambah, API-17 ubah / pindah kelas / nonaktifkan / kartu baru, API-18 hapus, API-19 impor CSV.
// Kode kartu QR dibuat dan disimpan server; tidak pernah ditampilkan di layar ini (C300 3.6).
// Admin TU mengelola; Kepala Sekolah hanya melihat (Tabel 3.7 C300).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { DataTable, MAX_PAGE_SIZE, type Column } from '../components/DataTable';
import { DeleteDialog } from '../components/DeleteDialog';
import { FormField, INPUT_CLASS, SelectField } from '../components/FormField';
import { ActiveBadge, CheckboxField, ReadOnlyNote, RowActions, WarningHint } from '../components/MasterData';
import { StatusMessage } from '../components/StatusMessage';
import { CHECK_FIELDS, fieldErrorFrom, messageOf, REQUIRED, type FieldErrors } from '../lib/forms';
import { useApiResource } from '../lib/useApiResource';
import type { ClassList } from './ClassesSection';
import { StudentImportPanel } from './StudentImportPanel';

export interface Student {
  id: number;
  nis: string;
  full_name: string;
  classroom: { id: number; name: string } | null;
  is_active: boolean;
  created_at: string;
}

interface StudentPage {
  items: Student[];
  total: number;
  limit: number;
  offset: number;
}

interface Filters {
  q: string;
  classroomId: string;
  status: string;
}

type Field = 'nis' | 'full_name' | 'classroom_id';
type Mode = { kind: 'closed' } | { kind: 'create' } | { kind: 'edit'; student: Student } | { kind: 'import' };

const FIELDS: Field[] = ['nis', 'full_name', 'classroom_id'];
const EMPTY_FILTERS: Filters = { q: '', classroomId: '', status: '' };
const BLOCKED_DELETE = new Set(['student_has_history']);
const LOAD_ERROR = 'Gagal: Daftar siswa tidak bisa dimuat';

function listPath(filters: Filters, page: number): string {
  const params = new URLSearchParams({
    limit: String(MAX_PAGE_SIZE),
    offset: String((page - 1) * MAX_PAGE_SIZE),
  });
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.classroomId) params.set('classroom_id', filters.classroomId);
  if (filters.status) params.set('is_active', filters.status);
  return `/admin/students?${params.toString()}`;
}

interface FormValues {
  nis: string;
  full_name: string;
  classroom_id: string;
  is_active: boolean;
  reset_qr_token: boolean;
}

interface StudentFormProps {
  mode: { kind: 'create' } | { kind: 'edit'; student: Student };
  classes: ClassList['items'];
  onSaved: (message: string) => void;
  onCancel: () => void;
}

function StudentForm({ mode, classes, onSaved, onCancel }: StudentFormProps) {
  const { request } = useAuth();
  const original = mode.kind === 'edit' ? mode.student : null;
  const [values, setValues] = useState<FormValues>({
    nis: original?.nis ?? '',
    full_name: original?.full_name ?? '',
    classroom_id: original?.classroom ? String(original.classroom.id) : '',
    is_active: original?.is_active ?? true,
    reset_qr_token: false,
  });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const firstInput = useRef<HTMLInputElement>(null);
  const title = original ? 'Ubah data siswa' : 'Tambah siswa';

  useEffect(() => {
    firstInput.current?.focus();
  }, []);

  const set = (key: Field) => (value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: FieldErrors<Field> = {};
    if (!values.nis.trim()) found.nis = REQUIRED;
    if (!values.full_name.trim()) found.full_name = REQUIRED;
    if (!original && !values.classroom_id) found.classroom_id = REQUIRED; // siswa baru wajib punya kelas
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFormError(CHECK_FIELDS);
      return;
    }
    const nis = values.nis.trim();
    const fullName = values.full_name.trim();
    const classroomId = values.classroom_id ? Number(values.classroom_id) : null;
    setFormError(null);
    setSaving(true);
    try {
      if (original) {
        // API-17: kirim hanya yang berubah. Kelas kosong = lepas dari kelas (lulus/pindah).
        const body: Record<string, unknown> = {};
        if (nis !== original.nis) body.nis = nis;
        if (fullName !== original.full_name) body.full_name = fullName;
        if (classroomId !== (original.classroom?.id ?? null)) body.classroom_id = classroomId;
        if (values.is_active !== original.is_active) body.is_active = values.is_active;
        if (values.reset_qr_token) body.reset_qr_token = true;
        if (Object.keys(body).length === 0) {
          onSaved('');
          return;
        }
        const saved = await request<Student>(`/admin/students/${original.id}`, { method: 'PATCH', body });
        onSaved(`Berhasil: Data siswa ${saved.full_name} disimpan`);
      } else {
        const saved = await request<Student>('/admin/students', {
          method: 'POST',
          body: { nis, full_name: fullName, classroom_id: classroomId },
        });
        onSaved(`Berhasil: Siswa ${saved.full_name} ditambahkan`);
      }
    } catch (err) {
      setFormError(messageOf(err, 'Gagal: Data siswa tidak bisa disimpan'));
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
      {formError && <StatusMessage variant="danger">{formError}</StatusMessage>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <FormField
          ref={firstInput}
          id="siswa-nis"
          label="NIS"
          autoComplete="off"
          inputMode="numeric"
          maxLength={40}
          value={values.nis}
          onChange={set('nis')}
          error={errors.nis}
        />
        <FormField
          id="siswa-nama"
          label="Nama lengkap"
          autoComplete="off"
          maxLength={120}
          value={values.full_name}
          onChange={set('full_name')}
          error={errors.full_name}
        />
        <SelectField
          id="siswa-kelas"
          label="Kelas"
          value={values.classroom_id}
          onChange={set('classroom_id')}
          error={errors.classroom_id}
        >
          <option value="">{original ? 'Tanpa kelas (lulus/pindah)' : 'Pilih kelas'}</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      </div>
      {!original && (
        <p className="text-text-muted">
          Kode kartu QR dibuat otomatis oleh sistem dan dicetak lewat menu Kartu QR.
        </p>
      )}
      {original && (
        <div className="flex flex-col gap-2">
          <CheckboxField
            label="Siswa aktif"
            checked={values.is_active}
            onChange={(checked) => setValues((v) => ({ ...v, is_active: checked }))}
          />
          <CheckboxField
            label="Buat kartu QR baru (kartu hilang atau rusak)"
            checked={values.reset_qr_token}
            onChange={(checked) => setValues((v) => ({ ...v, reset_qr_token: checked }))}
          />
          {values.reset_qr_token && (
            <WarningHint>kartu lama tidak bisa dipindai lagi. Cetak kartu baru lewat menu Kartu QR.</WarningHint>
          )}
          {!values.is_active && original.is_active && (
            <WarningHint>siswa nonaktif tidak muncul di daftar absen kelas.</WarningHint>
          )}
        </div>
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

function columnsFor(canEdit: boolean, onEdit: (s: Student) => void, onDelete: (s: Student) => void) {
  const columns: Column<Student>[] = [
    { key: 'full_name', header: 'Nama', render: (s) => <span className="font-semibold">{s.full_name}</span> },
    { key: 'nis', header: 'NIS', render: (s) => <span className="whitespace-nowrap">{s.nis}</span> },
    {
      key: 'classroom',
      header: 'Kelas',
      render: (s) => s.classroom?.name ?? <span className="whitespace-nowrap text-text-muted">Tanpa kelas</span>,
    },
    { key: 'status', header: 'Status', render: (s) => <ActiveBadge active={s.is_active} /> },
  ];
  if (canEdit) {
    columns.push({
      key: 'actions',
      header: 'Aksi',
      render: (s) => <RowActions label={s.full_name} onEdit={() => onEdit(s)} onDelete={() => onDelete(s)} />,
    });
  }
  return columns;
}

export function StudentsSection() {
  const { user, request } = useAuth();
  const canEdit = user?.role === 'admin';
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const { data, loading, error } = useApiResource<StudentPage>(listPath(applied, page), reload, LOAD_ERROR);
  const classes = useApiResource<ClassList>('/admin/classes', 0, 'Gagal: Daftar kelas tidak bisa dimuat');
  const classItems = classes.data?.items ?? [];
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [deleting, setDeleting] = useState<Student | null>(null);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setApplied({ ...draft });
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

  const set = (key: keyof Filters) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <div className="flex flex-col gap-4">
      <form
        role="search"
        aria-label="Cari siswa"
        onSubmit={search}
        className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto]"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="siswa-cari" className="font-semibold">
            Cari nama atau NIS
          </label>
          <input
            id="siswa-cari"
            type="search"
            maxLength={80}
            className={INPUT_CLASS}
            value={draft.q}
            onChange={(e) => set('q')(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="siswa-filter-kelas" className="font-semibold">
            Kelas
          </label>
          <select
            id="siswa-filter-kelas"
            className={INPUT_CLASS}
            value={draft.classroomId}
            onChange={(e) => set('classroomId')(e.target.value)}
          >
            <option value="">Semua kelas</option>
            {classItems.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="siswa-filter-status" className="font-semibold">
            Status siswa
          </label>
          <select
            id="siswa-filter-status"
            className={INPUT_CLASS}
            value={draft.status}
            onChange={(e) => set('status')(e.target.value)}
          >
            <option value="">Semua</option>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </select>
        </div>
        <Button type="submit" variant="secondary">
          Cari
        </Button>
      </form>

      {canEdit && mode.kind === 'closed' && (
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => open({ kind: 'create' })}>Tambah siswa</Button>
          <Button variant="secondary" onClick={() => open({ kind: 'import' })}>
            Impor CSV
          </Button>
        </div>
      )}

      {!canEdit && <ReadOnlyNote what="siswa" />}
      {notice && <StatusMessage variant="success">{notice}</StatusMessage>}

      {(mode.kind === 'create' || mode.kind === 'edit') && (
        <StudentForm
          key={mode.kind === 'edit' ? mode.student.id : 'baru'}
          mode={mode}
          classes={classItems}
          onSaved={finish}
          onCancel={() => setMode({ kind: 'closed' })}
        />
      )}

      {mode.kind === 'import' && (
        <StudentImportPanel
          exampleClass={classItems[0]?.name ?? '4A'}
          onImported={() => setReload((n) => n + 1)}
          onClose={() => setMode({ kind: 'closed' })}
        />
      )}

      {deleting && (
        <DeleteDialog
          title={`Hapus siswa ${deleting.full_name}?`}
          description="Data siswa dihapus permanen dan kartunya tidak berlaku. Siswa yang sudah punya riwayat absensi tidak bisa dihapus; nonaktifkan saja."
          onConfirm={async () =>
            (await request<{ message: string }>(`/admin/students/${deleting.id}`, { method: 'DELETE' })).message
          }
          fallback={
            deleting.is_active
              ? {
                  codes: BLOCKED_DELETE,
                  label: 'Nonaktifkan saja',
                  run: async () => {
                    await request(`/admin/students/${deleting.id}`, { method: 'PATCH', body: { is_active: false } });
                    return `Berhasil: ${deleting.full_name} dinonaktifkan`;
                  },
                }
              : undefined
          }
          onDone={finish}
          onCancel={() => setDeleting(null)}
        />
      )}

      {error && <StatusMessage variant="danger">{error}</StatusMessage>}
      <p aria-live="polite" className="sr-only">
        {loading ? 'Memuat daftar siswa…' : ''}
      </p>

      <DataTable
        caption={`Daftar siswa, urut nama (${data?.total ?? 0} siswa)`}
        columns={columnsFor(
          canEdit,
          (s) => open({ kind: 'edit', student: s }),
          (s) => {
            setNotice(null);
            setMode({ kind: 'closed' });
            setDeleting(s);
          },
        )}
        rows={data?.items ?? []}
        rowKey={(s) => s.id}
        emptyText={loading ? 'Memuat…' : 'Belum ada siswa yang cocok'}
        serverPagination={{ page, total: data?.total ?? 0, onPageChange: setPage, loading }}
      />
    </div>
  );
}
