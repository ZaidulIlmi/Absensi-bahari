// S07 Kartu QR siswa (F-13; SB9-F-04, C200 Fitur 4 dan UC-04). Hanya Admin TU (Tabel 3.7 C300).
// API-10 daftar kelas → API-15 siswa aktif kelas itu → API-14 PDF A4 (8 kartu per lembar).
// Cetak satu kelas, atau siswa terpilih saja (kartu pengganti setelah "Buat kartu QR baru" di S06).
// Kode kartu tidak pernah dikirim ke peramban kecuali di dalam PDF (D-36, D-47).
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { SelectField } from '../components/FormField';
import { WarningHint } from '../components/MasterData';
import { StatusMessage } from '../components/StatusMessage';
import { StudentCardPreview } from '../components/StudentCardPreview';
import { saveFile } from '../lib/download';
import { useApiResource } from '../lib/useApiResource';
import type { ClassList, Classroom } from './ClassesSection';
import type { Student } from './StudentsSection';

const CARDS_PER_PAGE = 8; // D-47: 2 × 4 kartu ukuran KTP per A4
const MAX_STUDENTS = 200; // batas API-15 per halaman dan batas siswa terpilih API-14

interface StudentPage {
  items: Student[];
  total: number;
}

interface Pdf {
  url: string;
  filename: string;
  cards: number;
}

type Busy = 'class' | 'selected' | null;

const pagesFor = (cards: number) => Math.ceil(cards / CARDS_PER_PAGE);

function studentsPath(classroomId: number): string {
  const params = new URLSearchParams({
    classroom_id: String(classroomId),
    is_active: 'true',
    limit: String(MAX_STUDENTS),
    offset: '0',
  });
  return `/admin/students?${params.toString()}`;
}

function pdfPath(classroomId: number, studentIds: number[]): string {
  const query = studentIds.map((id) => `student_id=${id}`).join('&');
  return `/admin/classes/${classroomId}/qr-cards.pdf${query ? `?${query}` : ''}`;
}

/** Halaman S07: pilih kelas, lihat contoh kartu, pilih siswa, unduh PDF. */
export function QrCardsPage() {
  const { download } = useAuth();
  const classes = useApiResource<ClassList>('/admin/classes', 0, 'Gagal: Daftar kelas tidak bisa dimuat');
  const [classId, setClassId] = useState('');
  const classroom: Classroom | null = classes.data?.items.find((c) => String(c.id) === classId) ?? null;
  const students = useApiResource<StudentPage>(
    classroom ? studentsPath(classroom.id) : null,
    0,
    'Gagal: Daftar siswa tidak bisa dimuat',
  );
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<Pdf | null>(null);
  const pdfUrl = useRef<string | null>(null);
  const requestId = useRef(0);

  // PDF lama dibuang dari memori saat diganti, saat kelas berganti, dan saat halaman ditutup.
  const replacePdf = (next: Pdf | null) => {
    if (pdfUrl.current) URL.revokeObjectURL(pdfUrl.current);
    pdfUrl.current = next?.url ?? null;
    setPdf(next);
  };
  useEffect(
    () => () => {
      if (pdfUrl.current) URL.revokeObjectURL(pdfUrl.current);
    },
    [],
  );

  const chooseClass = (value: string) => {
    requestId.current += 1; // jawaban PDF kelas lama diabaikan
    setClassId(value);
    setPicked(new Set());
    setBusy(null);
    setError(null);
    replacePdf(null);
  };

  const list = !students.loading && students.data ? students.data.items : [];
  const total = !students.loading && students.data ? students.data.total : 0;
  const empty = !students.loading && students.data !== null && total === 0;
  const previewStudent = list.find((s) => picked.has(s.id)) ?? list[0];

  const toggle = (id: number, on: boolean) => {
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const allPicked = list.length > 0 && list.every((s) => picked.has(s.id));

  async function print(kind: Exclude<Busy, null>) {
    if (!classroom) return;
    const ids = kind === 'selected' ? [...picked].sort((a, b) => a - b) : [];
    const id = ++requestId.current;
    setBusy(kind);
    setError(null);
    try {
      const file = await download(pdfPath(classroom.id, ids));
      if (id !== requestId.current) return;
      const cards = Number(file.headers.get('X-Card-Count')) || (ids.length > 0 ? ids.length : total);
      const filename = file.filename ?? `kartu-qr-${classroom.name}.pdf`;
      const url = URL.createObjectURL(file.blob);
      replacePdf({ url, filename, cards });
      saveFile(url, filename);
    } catch (err: unknown) {
      if (id !== requestId.current) return;
      setError(err instanceof ApiError ? err.message : 'Gagal: PDF kartu tidak bisa dibuat');
    } finally {
      if (id === requestId.current) setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Kartu QR Siswa</h1>
        <p className="text-text-muted">
          Cetak kartu presensi siswa dalam PDF A4, 8 kartu per lembar. Guru memindai QR di kartu lewat layar Pindai
          Kartu. Kode QR hanya ada di PDF, jadi simpan berkasnya dengan hati-hati.
        </p>
      </header>

      {classes.error && <StatusMessage variant="danger">{classes.error}</StatusMessage>}

      <div className="max-w-md rounded-xl border-2 border-primary-soft bg-surface p-4">
        <SelectField
          id="kelas"
          label="Kelas"
          value={classId}
          onChange={chooseClass}
          disabled={!classes.data}
          hint="Hanya siswa aktif yang dicetak."
        >
          <option value="">{classes.loading ? 'Memuat kelas…' : 'Pilih kelas'}</option>
          {classes.data?.items.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.active_student_count} siswa aktif)
            </option>
          ))}
        </SelectField>
      </div>

      {!classroom && !classes.error && (
        <p className="text-text-muted">Pilih kelas untuk melihat siswa dan contoh kartu.</p>
      )}

      {classroom && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section aria-labelledby="judul-cetak" className="flex flex-col gap-4">
            <h2 id="judul-cetak" className="text-xl font-bold">
              Kelas {classroom.name}
            </h2>
            {students.loading && <p className="text-text-muted">Memuat siswa…</p>}
            {students.error && <StatusMessage variant="danger">{students.error}</StatusMessage>}
            {empty && (
              <WarningHint>
                Belum ada data siswa pada kelas ini. Tambahkan siswa di Data Master lebih dulu.
              </WarningHint>
            )}
            {previewStudent && (
              <>
                <StudentCardPreview
                  fullName={previewStudent.full_name}
                  nis={previewStudent.nis}
                  classroom={classroom.name}
                />
                <p>
                  {total} kartu = {pagesFor(total)} lembar A4 (8 kartu per lembar, ukuran KTP).
                </p>
              </>
            )}
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => print('class')} disabled={busy !== null || total === 0}>
                {busy === 'class' ? 'Membuat PDF…' : 'Cetak Kartu Kelas (PDF)'}
              </Button>
              <Button variant="secondary" onClick={() => print('selected')} disabled={busy !== null || picked.size === 0}>
                {busy === 'selected' ? 'Membuat PDF…' : `Cetak Kartu Terpilih (${picked.size})`}
              </Button>
            </div>
            {error && <StatusMessage variant="danger">{error}</StatusMessage>}
            {pdf && (
              <StatusMessage variant="success">
                {`Berhasil: ${pdf.cards} kartu (${pagesFor(pdf.cards)} lembar A4) siap dicetak. Berkas ${pdf.filename} diunduh.`}
              </StatusMessage>
            )}
          </section>

          {list.length > 0 && (
            <section aria-labelledby="judul-siswa" className="flex flex-col gap-2">
              <h2 id="judul-siswa" className="text-xl font-bold">
                Pilih siswa (kartu pengganti)
              </h2>
              <p className="text-text-muted">
                Untuk kartu hilang atau rusak: buat kartu QR baru di Data Master, lalu cetak siswa itu saja.
              </p>
              <label className="flex min-h-touch items-center gap-3 self-start font-semibold">
                <input
                  type="checkbox"
                  className="h-6 w-6 shrink-0 accent-primary"
                  checked={allPicked}
                  onChange={(e) => setPicked(e.target.checked ? new Set(list.map((s) => s.id)) : new Set())}
                />
                Pilih semua ({list.length})
              </label>
              <ul
                aria-label={`Siswa aktif kelas ${classroom.name}`}
                className="flex max-h-[28rem] flex-col overflow-y-auto rounded-xl border-2 border-primary-soft"
              >
                {list.map((s) => (
                  <li key={s.id} className="border-b border-primary-soft last:border-b-0">
                    <label
                      className={`flex min-h-touch items-center gap-3 px-3 py-2 ${picked.has(s.id) ? 'bg-primary-soft' : ''}`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${s.full_name}`}
                        className="h-6 w-6 shrink-0 accent-primary"
                        checked={picked.has(s.id)}
                        onChange={(e) => toggle(s.id, e.target.checked)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{s.full_name}</span>
                        <span className="block text-text-muted">NIS {s.nis}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {total > list.length && (
                <p className="text-text-muted">
                  Menampilkan {list.length} dari {total} siswa. Cetak Kartu Kelas tetap mencakup semua siswa aktif.
                </p>
              )}
            </section>
          )}
        </div>
      )}

      {pdf && (
        <section aria-labelledby="judul-pdf" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="judul-pdf" className="text-xl font-bold">
              Pratinjau PDF
            </h2>
            <a
              href={pdf.url}
              download={pdf.filename}
              aria-label={`Unduh lagi ${pdf.filename}`}
              className="inline-flex min-h-touch items-center rounded-lg border-2 border-primary px-5 font-semibold text-primary no-underline"
            >
              Unduh lagi
            </a>
          </div>
          <iframe
            title="Pratinjau PDF kartu QR"
            src={pdf.url}
            className="h-[75vh] w-full rounded-xl border-2 border-primary-soft bg-background"
          />
          <p className="text-text-muted">
            Bila pratinjau tidak tampil (sebagian HP), buka berkas yang sudah diunduh. Cetak di kertas A4 dengan skala
            100% (ukuran asli), lalu gunting mengikuti tepi kartu.
          </p>
        </section>
      )}
    </div>
  );
}
