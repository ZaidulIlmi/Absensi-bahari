// F-06: S06 bagian Siswa (SB9-F-06, SB9-F-04, SB9-D-02) — API-15..19, termasuk unggah CSV.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { adminUser, kepsekUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { StudentsSection } from './StudentsSection';

afterEach(() => vi.unstubAllGlobals());

const CLASSES = {
  body: {
    items: [
      { id: 7, name: '4A', grade: '4', homeroom_teacher: {}, active_student_count: 2, student_count: 2 },
      { id: 8, name: '5A', grade: '5', homeroom_teacher: {}, active_student_count: 0, student_count: 0 },
    ],
    total: 2,
  },
};

function siswa(id: number, overrides: object = {}) {
  return {
    id,
    nis: `2024${String(id).padStart(3, '0')}`,
    full_name: `Siswa ${id}`,
    classroom: { id: 7, name: '4A' },
    is_active: true,
    created_at: '2026-12-01T01:00:00Z',
    ...overrides,
  };
}

const AHMAD = siswa(1, { full_name: 'Ahmad Fauzi', nis: '2024001' });
const BUNGA = siswa(2, { full_name: 'Bunga Citra', nis: '2024002', is_active: false, classroom: null });
const FIRST_PAGE = '/api/admin/students?limit=25&offset=0';

function page(items: object[], total = items.length) {
  return { body: { items, total, limit: 25, offset: 0 } };
}

type Routes = Record<string, MockReply | ((init: RequestInit) => MockReply)>;

function setup(user: object, routes: Routes = {}) {
  storeSession(user);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: user },
    'GET /api/admin/classes': CLASSES,
    [`GET ${FIRST_PAGE}`]: page([AHMAD, BUNGA]),
    ...routes,
  });
  render(
    <AuthProvider>
      <MemoryRouter>
        <StudentsSection />
      </MemoryRouter>
    </AuthProvider>,
  );
  return fetchMock;
}

const table = () => screen.getByRole('table', { name: /Daftar siswa/ });
const rowOf = (name: string) => within(table()).getByText(name).closest('tr') as HTMLElement;

describe('S06 bagian Siswa — daftar', () => {
  it('memuat halaman pertama 25 baris dan menampilkan isi', async () => {
    setup(adminUser);
    await within(table()).findByText('Ahmad Fauzi');
    expect(rowOf('Ahmad Fauzi')).toHaveTextContent('2024001');
    expect(rowOf('Ahmad Fauzi')).toHaveTextContent('4A');
    expect(rowOf('Ahmad Fauzi')).toHaveTextContent('Aktif');
    expect(rowOf('Bunga Citra')).toHaveTextContent('Tanpa kelas');
    expect(rowOf('Bunga Citra')).toHaveTextContent('Nonaktif');
  });

  it('filter cari, kelas, status dikirim ke API-15 dan kembali ke halaman 1', async () => {
    const { calls } = setup(adminUser, {
      'GET /api/admin/students?limit=25&offset=0&q=ahmad&classroom_id=7&is_active=true': page([AHMAD]),
    });
    await within(table()).findByText('Ahmad Fauzi');
    await screen.findByRole('option', { name: '4A' });
    fireEvent.change(screen.getByLabelText('Cari nama atau NIS'), { target: { value: ' ahmad ' } });
    fireEvent.change(screen.getByLabelText('Kelas', { selector: '#siswa-filter-kelas' }), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Status siswa'), { target: { value: 'true' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cari' }));
    await waitFor(() => expect(within(table()).queryByText('Bunga Citra')).not.toBeInTheDocument());
    expect(calls.at(-1)?.url).toBe('/api/admin/students?limit=25&offset=0&q=ahmad&classroom_id=7&is_active=true');
  });

  it('kepala sekolah tanpa tombol tambah, impor, ubah, hapus', async () => {
    setup(kepsekUser);
    await within(table()).findByText('Ahmad Fauzi');
    expect(screen.queryByRole('button', { name: /Tambah siswa|Impor CSV|Ubah|Hapus/ })).not.toBeInTheDocument();
    expect(screen.getByText(/hanya Admin TU yang bisa mengubah/)).toBeInTheDocument();
  });
});

describe('S06 bagian Siswa — tambah dan ubah (API-16, API-17)', () => {
  async function openForm(routes: Routes = {}) {
    const mock = setup(adminUser, routes);
    await within(table()).findByText('Ahmad Fauzi');
    fireEvent.click(screen.getByRole('button', { name: 'Tambah siswa' }));
    const form = screen.getByRole('form', { name: 'Tambah siswa' });
    return { ...mock, form };
  }

  it('kolom wajib kosong ditandai tanpa memanggil server', async () => {
    const { form, calls } = await openForm();
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(within(form).getAllByText('Kolom ini wajib diisi')).toHaveLength(3);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('berhasil menambah; kode kartu dibuat otomatis oleh server', async () => {
    const created = siswa(3, { full_name: 'Citra Ayu', nis: '2024003' });
    const { form, calls } = await openForm({ 'POST /api/admin/students': { status: 201, body: created } });
    expect(form).toHaveTextContent('Kode kartu QR dibuat otomatis');
    fireEvent.change(within(form).getByLabelText('NIS'), { target: { value: '2024003' } });
    fireEvent.change(within(form).getByLabelText('Nama lengkap'), { target: { value: 'Citra Ayu' } });
    fireEvent.change(within(form).getByLabelText('Kelas'), { target: { value: '7' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Siswa Citra Ayu ditambahkan');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      nis: '2024003',
      full_name: 'Citra Ayu',
      classroom_id: 7,
    });
  });

  it('NIS sudah terdaftar: kolom NIS ditandai, isian tetap (C200 Fitur 6)', async () => {
    const { form } = await openForm({
      'POST /api/admin/students': {
        status: 409,
        body: { detail: { code: 'duplicate', message: 'Gagal: NIS sudah terdaftar dalam basis data', field: 'nis' } },
      },
    });
    fireEvent.change(within(form).getByLabelText('NIS'), { target: { value: '2024001' } });
    fireEvent.change(within(form).getByLabelText('Nama lengkap'), { target: { value: 'Lain' } });
    fireEvent.change(within(form).getByLabelText('Kelas'), { target: { value: '7' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    const nis = within(form).getByLabelText('NIS');
    await waitFor(() => expect(nis).toHaveAttribute('aria-invalid', 'true'));
    expect(within(form).getByRole('alert')).toHaveTextContent('Gagal: NIS sudah terdaftar dalam basis data');
    expect(within(form).getByLabelText('Nama lengkap')).toHaveValue('Lain');
  });

  it('ubah: lepas dari kelas dan buat kartu QR baru', async () => {
    const { calls } = setup(adminUser, {
      'PATCH /api/admin/students/1': { body: { ...AHMAD, classroom: null } },
    });
    await within(table()).findByText('Ahmad Fauzi');
    fireEvent.click(within(rowOf('Ahmad Fauzi')).getByRole('button', { name: 'Ubah Ahmad Fauzi' }));
    const form = screen.getByRole('form', { name: 'Ubah data siswa' });
    expect(within(form).getByLabelText('NIS')).toHaveValue('2024001');
    expect(within(form).getByLabelText('Kelas')).toHaveValue('7');
    fireEvent.change(within(form).getByLabelText('Kelas'), { target: { value: '' } });
    fireEvent.click(within(form).getByLabelText(/Buat kartu QR baru/));
    expect(form).toHaveTextContent('kartu lama tidak bisa dipindai lagi');
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Data siswa Ahmad Fauzi disimpan');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ classroom_id: null, reset_qr_token: true });
  });
});

describe('S06 bagian Siswa — hapus (API-18)', () => {
  it('punya riwayat: tawarkan nonaktifkan', async () => {
    const { calls } = setup(adminUser, {
      'DELETE /api/admin/students/1': {
        status: 409,
        body: {
          detail: {
            code: 'student_has_history',
            message: 'Gagal: Siswa sudah punya riwayat absensi. Nonaktifkan siswa, jangan dihapus',
          },
        },
      },
      'PATCH /api/admin/students/1': { body: { ...AHMAD, is_active: false } },
    });
    await within(table()).findByText('Ahmad Fauzi');
    fireEvent.click(within(rowOf('Ahmad Fauzi')).getByRole('button', { name: 'Hapus Ahmad Fauzi' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Hapus siswa Ahmad Fauzi?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ya, hapus' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('riwayat absensi');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Nonaktifkan saja' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Ahmad Fauzi dinonaktifkan');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ is_active: false });
  });
});

describe('S06 bagian Siswa — impor CSV (API-19)', () => {
  async function openImport(routes: Routes = {}) {
    const mock = setup(adminUser, routes);
    await within(table()).findByText('Ahmad Fauzi');
    fireEvent.click(screen.getByRole('button', { name: 'Impor CSV' }));
    const panel = screen.getByRole('region', { name: 'Impor siswa dari CSV' });
    return { ...mock, panel };
  }

  it('petunjuk kolom dan contoh CSV yang bisa diunduh', async () => {
    const { panel } = await openImport();
    expect(panel).toHaveTextContent('nis, nama, kelas');
    const link = within(panel).getByRole('link', { name: 'Unduh contoh CSV' });
    expect(link).toHaveAttribute('download', 'contoh-impor-siswa.csv');
    expect(link.getAttribute('href')).toMatch(/^data:text\/csv/);
    expect(decodeURIComponent(link.getAttribute('href')!.split(',')[1])).toContain('nis,nama,kelas');
  });

  it('tanpa berkas: pesan merah tanpa memanggil server', async () => {
    const { panel, calls } = await openImport();
    fireEvent.click(within(panel).getByRole('button', { name: 'Unggah dan impor' }));
    expect(within(panel).getByRole('alert')).toHaveTextContent('Gagal: Pilih berkas CSV dulu');
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('berkas lebih dari 1 MB ditolak di perangkat', async () => {
    const { panel } = await openImport();
    const big = new File(['x'.repeat(1024 * 1024 + 1)], 'besar.csv', { type: 'text/csv' });
    fireEvent.change(within(panel).getByLabelText('Berkas CSV'), { target: { files: [big] } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Unggah dan impor' }));
    expect(within(panel).getByRole('alert')).toHaveTextContent('Gagal: Ukuran berkas maksimal 1 MB');
  });

  it('unggah: kirim berkas, tampilkan jumlah berhasil dan tabel baris gagal, daftar dimuat ulang', async () => {
    let listed = [AHMAD, BUNGA];
    const { panel, calls } = await openImport({
      'POST /api/admin/students/import': () => {
        listed = [AHMAD, BUNGA, siswa(5)];
        return {
          body: {
            total_rows: 4,
            imported: 2,
            failed: [
              { line: 3, nis: '', full_name: 'Tanpa NIS', kelas: '4A', reason: 'NIS wajib diisi' },
              { line: 5, nis: '9', full_name: 'Kelas Salah', kelas: '7Z', reason: 'Kelas "7Z" tidak ditemukan' },
            ],
          },
        };
      },
      [`GET ${FIRST_PAGE}`]: () => page(listed),
    });
    const file = new File(['nis,nama,kelas\n1,A,4A\n'], 'siswa.csv', { type: 'text/csv' });
    fireEvent.change(within(panel).getByLabelText('Berkas CSV'), { target: { files: [file] } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Unggah dan impor' }));

    expect(await within(panel).findByText('Berhasil: 2 dari 4 baris diimpor')).toBeInTheDocument();
    expect(within(panel).getByText(/2 baris gagal/)).toBeInTheDocument();
    const failures = within(panel).getByRole('table', { name: /Baris yang gagal diimpor/ });
    expect(within(failures).getAllByRole('row')).toHaveLength(3);
    expect(failures).toHaveTextContent('Kelas "7Z" tidak ditemukan');
    const sent = calls.find((c) => c.method === 'POST')?.body as FormData;
    expect((sent.get('file') as File).name).toBe('siswa.csv');
    expect(await within(table()).findByText('Siswa 5')).toBeInTheDocument();
  });

  it('server menolak berkas: pesan merah', async () => {
    const { panel } = await openImport({
      'POST /api/admin/students/import': {
        status: 422,
        body: {
          detail: { code: 'invalid_csv', message: 'Gagal: Baris pertama harus berisi judul kolom nis, nama, kelas' },
        },
      },
    });
    const file = new File(['a,b\n'], 'salah.csv', { type: 'text/csv' });
    fireEvent.change(within(panel).getByLabelText('Berkas CSV'), { target: { files: [file] } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Unggah dan impor' }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent('judul kolom nis, nama, kelas');
  });
});
