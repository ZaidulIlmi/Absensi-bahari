// S06 bagian Kelas (F-06; SB9-F-06). API-10 daftar, API-11 tambah, API-12 ubah, API-13 hapus.
// Wali kelas dipilih dari guru aktif (API-04 ?is_active=true). Admin TU mengelola; Kepala Sekolah
// hanya melihat (Tabel 3.7 C300). Server tetap memeriksa keunikan nama dan aturan hapus.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { DataTable, type Column } from '../components/DataTable';
import { DeleteDialog } from '../components/DeleteDialog';
import { FormField, SelectField } from '../components/FormField';
import { ReadOnlyNote, RowActions } from '../components/MasterData';
import { StatusMessage } from '../components/StatusMessage';
import { CHECK_FIELDS, fieldErrorFrom, messageOf, REQUIRED, type FieldErrors } from '../lib/forms';
import { useApiResource } from '../lib/useApiResource';
import { PromoteClass } from './PromoteClass';

interface HomeroomTeacher {
  id: number;
  full_name: string;
  nip: string;
  is_active: boolean;
}

export interface Classroom {
  id: number;
  name: string;
  grade: string;
  homeroom_teacher: HomeroomTeacher;
  active_student_count: number;
  student_count: number;
  created_at: string;
}

export interface ClassList {
  items: Classroom[];
  total: number;
}

interface TeacherOption {
  id: number;
  full_name: string;
  nip: string;
  role?: string;
}

type Field = 'name' | 'grade' | 'homeroom_teacher_id';
type Mode =
  | { kind: 'closed' }
  | { kind: 'create' }
  | { kind: 'edit'; classroom: Classroom }
  | { kind: 'promote'; classroom: Classroom };

const FIELDS: Field[] = ['name', 'grade', 'homeroom_teacher_id'];
const GRADES = ['1', '2', '3', '4', '5', '6']; // SD kelas 1–6 (C200 SB9-D-04, D-36)
const MAX_NAME = 80;
const LOAD_ERROR = 'Gagal: Daftar kelas tidak bisa dimuat';

interface FormValues {
  name: string;
  grade: string;
  homeroom_teacher_id: string;
}

function teacherLabel(t: { full_name: string; nip: string }) {
  return `${t.full_name} (${t.nip})`;
}

interface ClassFormProps {
  mode: Extract<Mode, { kind: 'create' } | { kind: 'edit' }>;
  onSaved: (message: string) => void;
  onCancel: () => void;
}

function ClassForm({ mode, onSaved, onCancel }: ClassFormProps) {
  const { request } = useAuth();
  const original = mode.kind === 'edit' ? mode.classroom : null;
  const [values, setValues] = useState<FormValues>({
    name: original?.name ?? '',
    grade: original?.grade ?? '',
    homeroom_teacher_id: original ? String(original.homeroom_teacher.id) : '',
  });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const teachers = useApiResource<{ items: TeacherOption[] }>(
    '/admin/teachers?is_active=true',
    0,
    'Gagal: Daftar guru tidak bisa dimuat',
  );
  const firstInput = useRef<HTMLInputElement>(null);
  const title = original ? 'Ubah data kelas' : 'Tambah kelas';

  useEffect(() => {
    firstInput.current?.focus();
  }, []);

  const set = (key: Field) => (value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  // Wali lama yang sudah nonaktif tetap terlihat sebagai pilihan saat ini.
  // D-58: karyawan tidak memindai kartu siswa, jadi tidak ditawarkan sebagai wali kelas.
  const options = (teachers.data?.items ?? []).filter((t) => t.role !== 'karyawan');
  const current = original?.homeroom_teacher;
  const showCurrent = current && !options.some((t) => t.id === current.id);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: FieldErrors<Field> = {};
    for (const key of FIELDS) if (!values[key].trim()) found[key] = REQUIRED;
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFormError(CHECK_FIELDS);
      return;
    }
    const body = {
      name: values.name.trim(),
      grade: values.grade,
      homeroom_teacher_id: Number(values.homeroom_teacher_id),
    };
    setFormError(null);
    setSaving(true);
    try {
      if (original) {
        // API-12: kirim hanya kolom yang berubah.
        const changes: Record<string, unknown> = {};
        if (body.name !== original.name) changes.name = body.name;
        if (body.grade !== original.grade) changes.grade = body.grade;
        if (body.homeroom_teacher_id !== original.homeroom_teacher.id) {
          changes.homeroom_teacher_id = body.homeroom_teacher_id;
        }
        if (Object.keys(changes).length === 0) {
          onSaved('');
          return;
        }
        const saved = await request<Classroom>(`/admin/classes/${original.id}`, { method: 'PATCH', body: changes });
        onSaved(`Berhasil: Data kelas ${saved.name} disimpan`);
      } else {
        const saved = await request<Classroom>('/admin/classes', { method: 'POST', body });
        onSaved(`Berhasil: Kelas ${saved.name} ditambahkan`);
      }
    } catch (err) {
      setFormError(messageOf(err, 'Gagal: Data kelas tidak bisa disimpan'));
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
      {teachers.error && <StatusMessage variant="danger">{teachers.error}</StatusMessage>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <FormField
          ref={firstInput}
          id="kelas-nama"
          label="Nama kelas"
          autoComplete="off"
          maxLength={MAX_NAME}
          value={values.name}
          onChange={set('name')}
          error={errors.name}
          hint="Contoh: 4A. Dipakai juga di kolom kelas berkas CSV siswa."
        />
        <SelectField id="kelas-tingkat" label="Tingkat" value={values.grade} onChange={set('grade')} error={errors.grade}>
          <option value="">Pilih tingkat</option>
          {GRADES.map((g) => (
            <option key={g} value={g}>
              Kelas {g}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="kelas-wali"
          label="Wali kelas"
          value={values.homeroom_teacher_id}
          onChange={set('homeroom_teacher_id')}
          error={errors.homeroom_teacher_id}
          hint="Hanya guru yang aktif. Satu guru boleh menjadi wali lebih dari satu kelas."
        >
          <option value="">Pilih guru</option>
          {options.map((t) => (
            <option key={t.id} value={t.id}>
              {teacherLabel(t)}
            </option>
          ))}
          {showCurrent && (
            <option value={current.id}>
              {teacherLabel(current)}
              {current.is_active ? '' : ' (nonaktif)'}
            </option>
          )}
        </SelectField>
      </div>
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

function columnsFor(
  canEdit: boolean,
  onEdit: (c: Classroom) => void,
  onDelete: (c: Classroom) => void,
  onPromote: (c: Classroom) => void,
) {
  const columns: Column<Classroom>[] = [
    { key: 'name', header: 'Kelas', render: (c) => <span className="font-semibold">{c.name}</span> },
    { key: 'grade', header: 'Tingkat', render: (c) => <span className="whitespace-nowrap">Kelas {c.grade}</span> },
    {
      key: 'homeroom',
      header: 'Wali kelas',
      render: (c) => (
        <span>
          {c.homeroom_teacher.full_name}
          {!c.homeroom_teacher.is_active && <span className="font-semibold text-warning"> (nonaktif)</span>}
        </span>
      ),
    },
    {
      key: 'students',
      header: 'Siswa',
      render: (c) => (
        <div className="whitespace-nowrap">
          <p>{c.active_student_count} siswa aktif</p>
          <p className="text-text-muted">dari {c.student_count} siswa</p>
        </div>
      ),
    },
  ];
  if (canEdit) {
    columns.push({
      key: 'actions',
      header: 'Aksi',
      render: (c) => (
        <div className="flex flex-wrap gap-2">
          <RowActions label={`kelas ${c.name}`} onEdit={() => onEdit(c)} onDelete={() => onDelete(c)} />
          {c.active_student_count > 0 && (
            <Button variant="secondary" aria-label={`Naik kelas ${c.name}`} onClick={() => onPromote(c)}>
              Naik kelas
            </Button>
          )}
        </div>
      ),
    });
  }
  return columns;
}

export function ClassesSection() {
  const { user, request } = useAuth();
  const canEdit = user?.role === 'admin';
  const [reload, setReload] = useState(0);
  const { data, loading, error } = useApiResource<ClassList>('/admin/classes', reload, LOAD_ERROR);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [deleting, setDeleting] = useState<Classroom | null>(null);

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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-text-muted">Setiap kelas punya satu wali kelas. Kelas urut tingkat lalu nama.</p>
        {canEdit && mode.kind === 'closed' && <Button onClick={() => open({ kind: 'create' })}>Tambah kelas</Button>}
      </div>

      {!canEdit && <ReadOnlyNote what="kelas" />}
      {notice && <StatusMessage variant="success">{notice}</StatusMessage>}

      {mode.kind === 'promote' && (
        <PromoteClass
          key={`naik-${mode.classroom.id}`}
          source={mode.classroom}
          classes={data?.items ?? []}
          onDone={finish}
          onCancel={() => setMode({ kind: 'closed' })}
        />
      )}

      {(mode.kind === 'create' || mode.kind === 'edit') && (
        <ClassForm
          key={mode.kind === 'edit' ? mode.classroom.id : 'baru'}
          mode={mode}
          onSaved={finish}
          onCancel={() => setMode({ kind: 'closed' })}
        />
      )}

      {deleting && (
        <DeleteDialog
          title={`Hapus kelas ${deleting.name}?`}
          description="Kelas yang masih punya siswa (aktif maupun nonaktif) atau riwayat sesi absensi tidak bisa dihapus."
          onConfirm={async () =>
            (await request<{ message: string }>(`/admin/classes/${deleting.id}`, { method: 'DELETE' })).message
          }
          onDone={finish}
          onCancel={() => setDeleting(null)}
        />
      )}

      {error && <StatusMessage variant="danger">{error}</StatusMessage>}
      <p aria-live="polite" className="sr-only">
        {loading ? 'Memuat daftar kelas…' : ''}
      </p>

      <DataTable
        caption={`Daftar kelas (${data?.total ?? 0} kelas)`}
        columns={columnsFor(
          canEdit,
          (c) => open({ kind: 'edit', classroom: c }),
          (c) => {
            setNotice(null);
            setMode({ kind: 'closed' });
            setDeleting(c);
          },
          (c) => open({ kind: 'promote', classroom: c }),
        )}
        rows={data?.items ?? []}
        rowKey={(c) => c.id}
        emptyText={loading ? 'Memuat…' : 'Belum ada kelas. Tambahkan kelas sebelum menambah siswa.'}
      />
    </div>
  );
}
