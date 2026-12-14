// F-06: S06 bagian Kelas (SB9-F-06) — API-10..13. Admin kelola; Kepala Sekolah hanya melihat.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { adminUser, kepsekUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { ClassesSection } from './ClassesSection';

afterEach(() => vi.unstubAllGlobals());

const ANI = { id: 1, full_name: 'Ani Lestari', nip: '1985', is_active: true };
const BUDI = { id: 2, full_name: 'Budi Santoso', nip: '1987', is_active: false };

function kelas(id: number, overrides: object = {}) {
  return {
    id,
    name: `${id}A`,
    grade: String(id),
    homeroom_teacher: ANI,
    active_student_count: 28,
    student_count: 30,
    created_at: '2026-12-01T01:00:00Z',
    ...overrides,
  };
}

const K4 = kelas(4);
const K5 = kelas(5, { homeroom_teacher: BUDI, active_student_count: 0, student_count: 0 });

const activeTeachers = {
  body: {
    items: [
      { id: 1, full_name: 'Ani Lestari', nip: '1985', is_active: true, username: 'bu.ani', role: 'guru' },
      { id: 3, full_name: 'Citra Dewi', nip: '1990', is_active: true, username: 'bu.citra', role: 'kepsek' },
      // D-58: karyawan tidak memindai kartu siswa, jadi tidak ditawarkan sebagai wali kelas.
      { id: 6, full_name: 'Rudi Hartono', nip: '1234567', is_active: true, username: 'pak.rudi', role: 'karyawan' },
    ],
    total: 3,
  },
};

type Routes = Record<string, MockReply | ((init: RequestInit) => MockReply)>;

function setup(user: object, routes: Routes = {}, list: object[] = [K4, K5]) {
  storeSession(user);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: user },
    'GET /api/admin/classes': { body: { items: list, total: list.length } },
    'GET /api/admin/teachers?is_active=true': activeTeachers,
    ...routes,
  });
  render(
    <AuthProvider>
      <MemoryRouter>
        <ClassesSection />
      </MemoryRouter>
    </AuthProvider>,
  );
  return fetchMock;
}

const table = () => screen.getByRole('table', { name: /Daftar kelas/ });
const rowOf = (name: string) => within(table()).getByText(name).closest('tr') as HTMLElement;

describe('S06 bagian Kelas — daftar', () => {
  it('menampilkan kelas, tingkat, wali, dan jumlah siswa aktif', async () => {
    setup(adminUser);
    await within(table()).findByText('4A');
    const row = rowOf('4A');
    expect(row).toHaveTextContent('Kelas 4');
    expect(row).toHaveTextContent('Ani Lestari');
    expect(row).toHaveTextContent('28 siswa aktif');
    expect(row).toHaveTextContent('dari 30');
    expect(rowOf('5A')).toHaveTextContent('Budi Santoso (nonaktif)');
  });

  it('kepala sekolah tanpa tombol tambah, ubah, hapus', async () => {
    setup(kepsekUser);
    await within(table()).findByText('4A');
    expect(screen.queryByRole('button', { name: 'Tambah kelas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ubah|Hapus/ })).not.toBeInTheDocument();
    expect(screen.getByText(/hanya Admin TU yang bisa mengubah/)).toBeInTheDocument();
  });

  it('gagal memuat diberi pesan merah', async () => {
    setup(adminUser, { 'GET /api/admin/classes': { status: 500, body: {} } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Terjadi kesalahan di server (kode 500)');
  });
});

describe('S06 bagian Kelas — tambah (API-11)', () => {
  async function openForm(routes: Routes = {}) {
    const mock = setup(adminUser, routes);
    await within(table()).findByText('4A');
    fireEvent.click(screen.getByRole('button', { name: 'Tambah kelas' }));
    const form = screen.getByRole('form', { name: 'Tambah kelas' });
    await within(form).findByRole('option', { name: /Citra Dewi/ });
    return { ...mock, form };
  }

  it('kolom wajib kosong ditandai tanpa memanggil server', async () => {
    const { form, calls } = await openForm();
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(within(form).getAllByText('Kolom ini wajib diisi')).toHaveLength(3);
    expect(within(form).getByLabelText('Wali kelas')).toHaveAttribute('aria-invalid', 'true');
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('pilihan wali kelas = guru aktif dari API-04, tanpa karyawan (D-58)', async () => {
    const { form } = await openForm();
    const options = within(within(form).getByLabelText('Wali kelas')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Pilih guru', 'Ani Lestari (1985)', 'Citra Dewi (1990)']);
  });

  it('berhasil: kirim data, pesan hijau, daftar dimuat ulang', async () => {
    let list = [K4, K5];
    const created = kelas(1, { name: '1A', grade: '1', homeroom_teacher: { ...ANI, id: 3, full_name: 'Citra Dewi' } });
    const { form, calls } = await openForm({
      'POST /api/admin/classes': () => {
        list = [created, K4, K5];
        return { status: 201, body: created };
      },
      'GET /api/admin/classes': () => ({ body: { items: list, total: list.length } }),
    });
    fireEvent.change(within(form).getByLabelText('Nama kelas'), { target: { value: ' 1A ' } });
    fireEvent.change(within(form).getByLabelText('Tingkat'), { target: { value: '1' } });
    fireEvent.change(within(form).getByLabelText('Wali kelas'), { target: { value: '3' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Kelas 1A ditambahkan');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: '1A', grade: '1', homeroom_teacher_id: 3 });
    expect(await within(table()).findByText('1A')).toBeInTheDocument();
  });

  it('nama kelas sudah dipakai: kolom ditandai, formulir tetap terisi', async () => {
    const { form } = await openForm({
      'POST /api/admin/classes': {
        status: 409,
        body: { detail: { code: 'duplicate', message: 'Gagal: Nama kelas sudah dipakai', field: 'name' } },
      },
    });
    fireEvent.change(within(form).getByLabelText('Nama kelas'), { target: { value: '4a' } });
    fireEvent.change(within(form).getByLabelText('Tingkat'), { target: { value: '4' } });
    fireEvent.change(within(form).getByLabelText('Wali kelas'), { target: { value: '1' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    const name = within(form).getByLabelText('Nama kelas');
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(name).toHaveAccessibleDescription(/Nama kelas sudah dipakai/);
    expect(name).toHaveValue('4a');
  });
});

describe('S06 bagian Kelas — ubah (API-12) dan hapus (API-13)', () => {
  it('ganti wali kelas; wali lama yang nonaktif tetap muncul di pilihan', async () => {
    const { calls } = setup(adminUser, {
      'PATCH /api/admin/classes/5': { body: { ...K5, homeroom_teacher: ANI } },
    });
    await within(table()).findByText('5A');
    fireEvent.click(within(rowOf('5A')).getByRole('button', { name: 'Ubah kelas 5A' }));
    const form = screen.getByRole('form', { name: 'Ubah data kelas' });
    const select = within(form).getByLabelText('Wali kelas');
    await within(form).findByRole('option', { name: /Citra Dewi/ });
    expect(select).toHaveValue('2');
    expect(within(select).getByRole('option', { name: 'Budi Santoso (1987) (nonaktif)' })).toBeInTheDocument();
    expect(within(form).getByLabelText('Nama kelas')).toHaveValue('5A');
    fireEvent.change(select, { target: { value: '1' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Data kelas 5A disimpan');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ homeroom_teacher_id: 1 });
  });

  it('hapus kelas kosong setelah konfirmasi', async () => {
    let list = [K4, K5];
    setup(adminUser, {
      'DELETE /api/admin/classes/5': () => {
        list = [K4];
        return { body: { message: 'Berhasil: Kelas 5A dihapus' } };
      },
      'GET /api/admin/classes': () => ({ body: { items: list, total: list.length } }),
    });
    await within(table()).findByText('5A');
    fireEvent.click(within(rowOf('5A')).getByRole('button', { name: 'Hapus kelas 5A' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Hapus kelas 5A?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ya, hapus' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Kelas 5A dihapus');
    await waitFor(() => expect(within(table()).queryByText('5A')).not.toBeInTheDocument());
  });

  it('kelas masih punya siswa: pesan merah, tombol hapus nonaktif', async () => {
    setup(adminUser, {
      'DELETE /api/admin/classes/4': {
        status: 409,
        body: {
          detail: {
            code: 'classroom_has_students',
            message: 'Gagal: Kelas 4A masih punya 30 siswa. Pindahkan atau hapus siswanya dulu',
          },
        },
      },
    });
    await within(table()).findByText('4A');
    fireEvent.click(within(rowOf('4A')).getByRole('button', { name: 'Hapus kelas 4A' }));
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ya, hapus' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('masih punya 30 siswa');
    expect(within(dialog).getByRole('button', { name: 'Ya, hapus' })).toBeDisabled();
  });
});
