// F-05: S06 Data Master bagian Guru (SB9-F-06, SB9-F-09) — API-04..07.
// Admin TU menambah/mengubah/menghapus; Kepala Sekolah hanya melihat (Tabel 3.7, D-27).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { adminUser, kepsekUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { DataMasterPage } from './DataMasterPage';

afterEach(() => vi.unstubAllGlobals());

function teacher(id: number, overrides: object = {}) {
  return {
    id,
    user_id: 100 + id,
    username: `guru.${id}`,
    full_name: `Guru ${id}`,
    nip: `NIP-${id}`,
    is_active: true,
    face_enrolled: false,
    face_enrolled_at: null,
    homeroom_classes: [],
    created_at: '2026-12-01T01:00:00Z',
    ...overrides,
  };
}

const ANI = teacher(1, {
  full_name: 'Ani Lestari',
  username: 'bu.ani',
  nip: '198501012010012001',
  homeroom_classes: [{ id: 7, name: '4A' }],
  face_enrolled: true,
});
const BUDI = teacher(2, { full_name: 'Budi Santoso', username: 'pak.budi', nip: '198701012010011001', is_active: false });

type Routes = Record<string, MockReply | ((init: RequestInit) => MockReply)>;

const OTHER_TABS: Routes = {
  'GET /api/admin/classes': { body: { items: [], total: 0 } },
  'GET /api/admin/students?limit=25&offset=0': { body: { items: [], total: 0, limit: 25, offset: 0 } },
};

function setup(user: object, routes: Routes = {}, list: object[] = [ANI, BUDI]) {
  storeSession(user);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: user },
    'GET /api/admin/teachers': { body: { items: list, total: list.length } },
    ...routes,
  });
  render(
    <AuthProvider>
      <MemoryRouter>
        <DataMasterPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  return fetchMock;
}

const table = () => screen.getByRole('table', { name: /Daftar guru/ });
const rowOf = (name: string) => within(table()).getByText(name).closest('tr') as HTMLElement;

describe('S06 bagian Guru — daftar', () => {
  it('menampilkan judul S06, tab Guru aktif, dan tabel guru', async () => {
    setup(adminUser);
    expect(screen.getByRole('heading', { level: 1, name: 'Data Master' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Guru & Karyawan' })).toHaveAttribute('aria-selected', 'true');
    expect(await within(table()).findByText('Ani Lestari')).toBeInTheDocument();
    const ani = rowOf('Ani Lestari');
    expect(ani).toHaveTextContent('bu.ani');
    expect(ani).toHaveTextContent('198501012010012001');
    expect(ani).toHaveTextContent('4A');
    expect(ani).toHaveTextContent('Sudah direkam');
    expect(ani).toHaveTextContent('Aktif');
    expect(rowOf('Budi Santoso')).toHaveTextContent('Nonaktif');
    expect(rowOf('Budi Santoso')).toHaveTextContent('Belum direkam');
  });

  it('pencarian dan filter status dikirim ke API-04', async () => {
    const { calls } = setup(adminUser, {
      'GET /api/admin/teachers?q=ani&is_active=true': { body: { items: [ANI], total: 1 } },
    });
    await within(table()).findByText('Ani Lestari');
    fireEvent.change(screen.getByLabelText('Cari nama, username, atau NBM'), { target: { value: ' ani ' } });
    fireEvent.change(screen.getByLabelText('Status akun'), { target: { value: 'true' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cari' }));
    await waitFor(() => expect(within(table()).queryByText('Budi Santoso')).not.toBeInTheDocument());
    expect(calls.at(-1)?.url).toBe('/api/admin/teachers?q=ani&is_active=true');
  });

  it('daftar kosong dan gagal muat diberi pesan', async () => {
    setup(adminUser, { 'GET /api/admin/teachers': { status: 500, body: {} } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Terjadi kesalahan di server (kode 500)');
  });

  it('F-06: tab Kelas dan Siswa menampilkan tabelnya', async () => {
    setup(adminUser, OTHER_TABS);
    fireEvent.click(screen.getByRole('tab', { name: 'Kelas' }));
    expect(screen.getByRole('tab', { name: 'Kelas' })).toHaveAttribute('aria-selected', 'true');
    expect(await within(screen.getByRole('tabpanel')).findByRole('table', { name: /Daftar kelas/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Siswa' }));
    expect(await within(screen.getByRole('tabpanel')).findByRole('table', { name: /Daftar siswa/ })).toBeInTheDocument();
  });

  it('tombol panah kiri/kanan berpindah tab (pola tab WAI-ARIA)', async () => {
    setup(adminUser, OTHER_TABS);
    const guru = screen.getByRole('tab', { name: 'Guru & Karyawan' });
    fireEvent.keyDown(guru, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Siswa' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Siswa' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Siswa' }), { key: 'ArrowRight' });
    expect(guru).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(guru, { key: 'Enter' });
    expect(guru).toHaveAttribute('aria-selected', 'true');
    expect(await within(table()).findByText('Ani Lestari')).toBeInTheDocument();
  });
});

describe('S06 bagian Guru — Kepala Sekolah hanya melihat', () => {
  it('tanpa tombol tambah, ubah, hapus', async () => {
    setup(kepsekUser);
    await within(table()).findByText('Ani Lestari');
    expect(screen.queryByRole('button', { name: 'Tambah guru atau karyawan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ubah/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hapus/ })).not.toBeInTheDocument();
    expect(screen.getByText(/hanya Admin TU yang bisa mengubah/)).toBeInTheDocument();
  });
});

describe('S06 bagian Guru — tambah (API-05)', () => {
  async function openForm(routes: Routes = {}) {
    const mock = setup(adminUser, routes);
    await within(table()).findByText('Ani Lestari');
    fireEvent.click(screen.getByRole('button', { name: 'Tambah guru atau karyawan' }));
    const form = screen.getByRole('form', { name: 'Tambah guru atau karyawan' });
    return { ...mock, form };
  }

  function fill(form: HTMLElement, values: Record<string, string>) {
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    }
  }

  const VALID = {
    'Nama lengkap': 'Citra Dewi',
    NBM: '199001012015012001',
    Username: 'bu.citra',
    'Kata sandi awal': 'SandiAwal-2026',
  };

  it('kolom wajib kosong ditandai "Kolom ini wajib diisi" tanpa memanggil server', async () => {
    const { form, calls } = await openForm();
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    const nama = within(form).getByLabelText('Nama lengkap');
    expect(nama).toHaveAttribute('aria-invalid', 'true');
    expect(nama).toHaveAccessibleDescription(/Kolom ini wajib diisi/);
    expect(within(form).getAllByText('Kolom ini wajib diisi')).toHaveLength(4);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('kata sandi kurang dari 8 karakter ditolak di formulir', async () => {
    const { form } = await openForm();
    fill(form, { ...VALID, 'Kata sandi awal': 'pendek' });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(within(form).getByLabelText('Kata sandi awal')).toHaveAccessibleDescription(/minimal 8 karakter/);
  });

  it('berhasil: kirim data, pesan hijau, daftar dimuat ulang', async () => {
    let listed = [ANI, BUDI];
    const created = teacher(3, { full_name: 'Citra Dewi', username: 'bu.citra', nip: '199001012015012001' });
    const { form, calls } = await openForm({
      'POST /api/admin/teachers': () => {
        listed = [ANI, BUDI, created];
        return { status: 201, body: created };
      },
      'GET /api/admin/teachers': () => ({ body: { items: listed, total: listed.length } }),
    });
    fill(form, VALID);
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Guru Citra Dewi ditambahkan');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      full_name: 'Citra Dewi',
      nip: '199001012015012001',
      username: 'bu.citra',
      password: 'SandiAwal-2026',
      role: 'guru',
    });
    expect(await within(table()).findByText('Citra Dewi')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Tambah guru atau karyawan' })).not.toBeInTheDocument();
  });

  it('NBM/username sudah dipakai: pesan merah di kolomnya, formulir tetap terisi (C200 UC-06)', async () => {
    const { form } = await openForm({
      'POST /api/admin/teachers': {
        status: 409,
        body: { detail: { code: 'duplicate', message: 'Gagal: NBM sudah terdaftar', field: 'nip' } },
      },
    });
    fill(form, VALID);
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    const nip = within(form).getByLabelText('NBM');
    await waitFor(() => expect(nip).toHaveAttribute('aria-invalid', 'true'));
    expect(nip).toHaveAccessibleDescription(/NBM sudah terdaftar/);
    expect(within(form).getByRole('alert')).toHaveTextContent('Gagal: NBM sudah terdaftar');
    expect(within(form).getByLabelText('Nama lengkap')).toHaveValue('Citra Dewi');
    expect(within(form).getByLabelText('Username')).toHaveValue('bu.citra');
  });

  it('Batal menutup formulir', async () => {
    const { form } = await openForm();
    fireEvent.click(within(form).getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('form', { name: 'Tambah guru atau karyawan' })).not.toBeInTheDocument();
  });
});

describe('S06 bagian Guru — ubah (API-06)', () => {
  it('formulir terisi data lama; username tidak bisa diubah; hanya kolom yang berubah dikirim', async () => {
    const { calls } = setup(adminUser, {
      'PATCH /api/admin/teachers/1': { body: { ...ANI, full_name: 'Ani L.', is_active: false } },
    });
    await within(table()).findByText('Ani Lestari');
    fireEvent.click(within(rowOf('Ani Lestari')).getByRole('button', { name: 'Ubah Ani Lestari' }));
    const form = screen.getByRole('form', { name: 'Ubah data guru' });
    expect(within(form).getByLabelText('Nama lengkap')).toHaveValue('Ani Lestari');
    expect(within(form).getByLabelText('NBM')).toHaveValue('198501012010012001');
    expect(within(form).queryByLabelText('Username')).not.toBeInTheDocument();
    expect(form).toHaveTextContent('bu.ani');
    fireEvent.change(within(form).getByLabelText('Nama lengkap'), { target: { value: 'Ani L.' } });
    fireEvent.click(within(form).getByLabelText('Akun aktif'));
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Data guru Ani L. disimpan');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ full_name: 'Ani L.', is_active: false });
  });

  it('kata sandi baru boleh dikosongkan; bila diisi dikirim', async () => {
    const { calls } = setup(adminUser, { 'PATCH /api/admin/teachers/2': { body: BUDI } });
    await within(table()).findByText('Budi Santoso');
    fireEvent.click(within(rowOf('Budi Santoso')).getByRole('button', { name: 'Ubah Budi Santoso' }));
    const form = screen.getByRole('form', { name: 'Ubah data guru' });
    fireEvent.change(within(form).getByLabelText(/Kata sandi baru/), { target: { value: 'SandiBaru-2027' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    await screen.findByRole('status');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ password: 'SandiBaru-2027' });
  });
});

describe('S06 bagian Guru — hapus (API-07)', () => {
  it('minta konfirmasi lalu hapus', async () => {
    let listed = [ANI, BUDI];
    const { calls } = setup(adminUser, {
      'DELETE /api/admin/teachers/2': () => {
        listed = [ANI];
        return { body: { message: 'Berhasil: Data guru dihapus' } };
      },
      'GET /api/admin/teachers': () => ({ body: { items: listed, total: listed.length } }),
    });
    await within(table()).findByText('Budi Santoso');
    fireEvent.click(within(rowOf('Budi Santoso')).getByRole('button', { name: 'Hapus Budi Santoso' }));
    const dialog = screen.getByRole('alertdialog', { name: /Hapus guru Budi Santoso/ });
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ya, hapus' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Data guru dihapus');
    await waitFor(() => expect(within(table()).queryByText('Budi Santoso')).not.toBeInTheDocument());
  });

  it('ditolak karena masih wali kelas: pesan merah dan tawaran nonaktifkan', async () => {
    const { calls } = setup(adminUser, {
      'DELETE /api/admin/teachers/1': {
        status: 409,
        body: {
          detail: {
            code: 'teacher_is_homeroom',
            message: 'Gagal: Guru masih menjadi wali kelas 4A. Ganti wali kelas dulu, atau nonaktifkan guru',
          },
        },
      },
      'PATCH /api/admin/teachers/1': { body: { ...ANI, is_active: false } },
    });
    await within(table()).findByText('Ani Lestari');
    fireEvent.click(within(rowOf('Ani Lestari')).getByRole('button', { name: 'Hapus Ani Lestari' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Ya, hapus' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('wali kelas 4A');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Nonaktifkan saja' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Ani Lestari dinonaktifkan');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ is_active: false });
  });

  it('Batal menutup konfirmasi tanpa menghapus', async () => {
    const { calls } = setup(adminUser);
    await within(table()).findByText('Budi Santoso');
    fireEvent.click(within(rowOf('Budi Santoso')).getByRole('button', { name: 'Hapus Budi Santoso' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);
  });
});

describe('S06 bagian Guru — akun Kepala Sekolah', () => {
  it('Admin TU memilih peran Kepala Sekolah; peran ikut terkirim dan tampil di daftar', async () => {
    const kepala = teacher(9, { full_name: 'Ibu Kepala', username: 'kepsek', role: 'kepsek' });
    const listed: object[] = [];
    const { calls } = setup(adminUser, {
      'POST /api/admin/teachers': () => {
        listed.push(kepala);
        return { status: 201, body: kepala };
      },
      'GET /api/admin/teachers': () => ({ body: { items: listed, total: listed.length } }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Tambah guru atau karyawan' }));
    const form = screen.getByRole('form', { name: 'Tambah guru atau karyawan' });
    fireEvent.change(within(form).getByLabelText('Nama lengkap'), { target: { value: 'Ibu Kepala' } });
    fireEvent.change(within(form).getByLabelText('NBM'), { target: { value: '197001012000012001' } });
    fireEvent.change(within(form).getByLabelText('Username'), { target: { value: 'kepsek' } });
    fireEvent.change(within(form).getByLabelText('Kata sandi awal'), { target: { value: 'SandiAwal-2026' } });
    fireEvent.change(within(form).getByLabelText('Peran'), { target: { value: 'kepsek' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Kepala Sekolah Ibu Kepala ditambahkan');
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ role: 'kepsek' });
    expect(await within(table()).findByText('Kepala Sekolah')).toBeInTheDocument();
  });
});

describe('S06 bagian Guru — akun Karyawan (D-58)', () => {
  it('Admin TU memilih peran Karyawan; peran terkirim dan penanda Karyawan tampil di daftar', async () => {
    const rudi = teacher(10, { full_name: 'Rudi Hartono', username: 'pak.rudi', role: 'karyawan', nip: '1234567' });
    const listed: object[] = [];
    const { calls } = setup(adminUser, {
      'POST /api/admin/teachers': () => {
        listed.push(rudi);
        return { status: 201, body: rudi };
      },
      'GET /api/admin/teachers': () => ({ body: { items: listed, total: listed.length } }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Tambah guru atau karyawan' }));
    const form = screen.getByRole('form', { name: 'Tambah guru atau karyawan' });
    const role = within(form).getByLabelText('Peran');
    expect(within(role).getAllByRole('option').map((o) => o.textContent)).toEqual(['Guru', 'Kepala Sekolah', 'Karyawan']);
    fireEvent.change(within(form).getByLabelText('Nama lengkap'), { target: { value: 'Rudi Hartono' } });
    fireEvent.change(within(form).getByLabelText('NBM'), { target: { value: '1234567' } });
    fireEvent.change(within(form).getByLabelText('Username'), { target: { value: 'pak.rudi' } });
    fireEvent.change(within(form).getByLabelText('Kata sandi awal'), { target: { value: 'SandiAwal-2026' } });
    fireEvent.change(role, { target: { value: 'karyawan' } });
    expect(role).toHaveAccessibleDescription(/tidak memindai kartu siswa/);
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Karyawan Rudi Hartono ditambahkan');
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ role: 'karyawan', nip: '1234567' });
    expect(await within(table()).findByText('Karyawan')).toBeInTheDocument();
    expect(within(table()).getByRole('columnheader', { name: 'NBM' })).toBeInTheDocument();
  });
});
