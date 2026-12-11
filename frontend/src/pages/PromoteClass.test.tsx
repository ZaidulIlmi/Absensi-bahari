// Kenaikan kelas (API-47): Admin TU memilih kelas tujuan atau "Lulus", menghapus centang siswa
// yang tinggal kelas, lalu memproses. Kelas tujuan yang masih berisi siswa perlu konfirmasi.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { adminUser, kepsekUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { ClassesSection } from './ClassesSection';

afterEach(() => vi.unstubAllGlobals());

const WALI = { id: 1, full_name: 'Ani Lestari', nip: '1985', is_active: true };
const kelas = (id: number, name: string, grade: string, active: number) => ({
  id,
  name,
  grade,
  homeroom_teacher: WALI,
  active_student_count: active,
  student_count: active,
  created_at: '2026-12-01T01:00:00Z',
});
const K4 = kelas(4, '4A', '4', 2);
const K5 = kelas(5, '5A', '5', 0);
const K6 = kelas(6, '6A', '6', 1);

const siswa = (id: number, name: string) => ({
  id,
  nis: `NIS${id}`,
  full_name: name,
  classroom: { id: 4, name: '4A' },
  is_active: true,
  created_at: '2026-12-01T01:00:00Z',
});
const STUDENTS = { body: { items: [siswa(11, 'Ahmad'), siswa(12, 'Bunga')], total: 2 } };

type Routes = Record<string, MockReply | ((init: RequestInit) => MockReply)>;

function setup(user: object, routes: Routes = {}) {
  storeSession(user);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: user },
    'GET /api/admin/classes': { body: { items: [K4, K5, K6], total: 3 } },
    'GET /api/admin/students?classroom_id=4&is_active=true&limit=200': STUDENTS,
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

async function openPromote() {
  fireEvent.click(await screen.findByRole('button', { name: 'Naik kelas 4A' }));
  return screen.findByRole('form', { name: 'Kenaikan kelas 4A' });
}

describe('kenaikan kelas', () => {
  it('Kepala Sekolah tidak melihat tombol naik kelas', async () => {
    setup(kepsekUser);
    await screen.findByText('4A');
    expect(screen.queryByRole('button', { name: /Naik kelas/ })).not.toBeInTheDocument();
  });

  it('semua siswa aktif tercentang; yang tinggal kelas dihapus centangnya; siswa terpilih naik', async () => {
    const fetchMock = setup(adminUser, {
      'POST /api/admin/classes/4/promote': {
        body: { moved: 1, graduated: false, target: { id: 5, name: '5A' }, remaining: 1, message: 'Berhasil: 1 siswa naik ke kelas 5A' },
      },
    });
    const form = await openPromote();
    const ahmad = await within(form).findByRole('checkbox', { name: 'Ahmad (NIS11)' });
    const bunga = within(form).getByRole('checkbox', { name: 'Bunga (NIS12)' });
    expect(ahmad).toBeChecked();
    expect(bunga).toBeChecked();
    fireEvent.change(within(form).getByLabelText('Kelas tujuan'), { target: { value: '5' } });
    fireEvent.click(bunga);
    expect(within(form).getByText('1 dari 2 siswa dipilih')).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: 'Proses kenaikan kelas' }));
    expect(await screen.findByText('Berhasil: 1 siswa naik ke kelas 5A')).toBeInTheDocument();
    const call = fetchMock.calls.find((c) => c.method === 'POST');
    expect(call?.body).toEqual({ target_classroom_id: 5, student_ids: [11], confirm_nonempty: false });
  });

  it('pilihan Lulus mengirim kelas tujuan kosong', async () => {
    const fetchMock = setup(adminUser, {
      'POST /api/admin/classes/4/promote': {
        body: { moved: 2, graduated: true, target: null, remaining: 0, message: 'Berhasil: 2 siswa lulus dari kelas 4A' },
      },
    });
    const form = await openPromote();
    await within(form).findByRole('checkbox', { name: 'Ahmad (NIS11)' });
    fireEvent.change(within(form).getByLabelText('Kelas tujuan'), { target: { value: 'lulus' } });
    expect(within(form).getByText(/Siswa yang lulus menjadi nonaktif/)).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: 'Proses kenaikan kelas' }));
    expect(await screen.findByText('Berhasil: 2 siswa lulus dari kelas 4A')).toBeInTheDocument();
    expect(fetchMock.calls.find((c) => c.method === 'POST')?.body).toEqual({
      target_classroom_id: null,
      student_ids: [11, 12],
      confirm_nonempty: false,
    });
  });

  it('kelas tujuan masih berisi siswa: peringatan, wajib centang konfirmasi sebelum diproses', async () => {
    const fetchMock = setup(adminUser, {
      'POST /api/admin/classes/4/promote': {
        body: { moved: 2, graduated: false, target: { id: 6, name: '6A' }, remaining: 0, message: 'Berhasil: 2 siswa naik ke kelas 6A' },
      },
    });
    const form = await openPromote();
    await within(form).findByRole('checkbox', { name: 'Ahmad (NIS11)' });
    fireEvent.change(within(form).getByLabelText('Kelas tujuan'), { target: { value: '6' } });
    expect(within(form).getByText(/Kelas 6A masih berisi 1 siswa aktif/)).toBeInTheDocument();
    const submit = within(form).getByRole('button', { name: 'Proses kenaikan kelas' });
    expect(submit).toBeDisabled();
    fireEvent.click(within(form).getByRole('checkbox', { name: /Tetap gabungkan/ }));
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() =>
      expect(fetchMock.calls.find((c) => c.method === 'POST')?.body).toMatchObject({ confirm_nonempty: true }),
    );
  });

  it('tanpa kelas tujuan atau tanpa siswa terpilih tidak bisa diproses', async () => {
    setup(adminUser);
    const form = await openPromote();
    const ahmad = await within(form).findByRole('checkbox', { name: 'Ahmad (NIS11)' });
    const submit = within(form).getByRole('button', { name: 'Proses kenaikan kelas' });
    expect(submit).toBeDisabled();
    fireEvent.change(within(form).getByLabelText('Kelas tujuan'), { target: { value: '5' } });
    expect(submit).toBeEnabled();
    fireEvent.click(ahmad);
    fireEvent.click(within(form).getByRole('checkbox', { name: 'Bunga (NIS12)' }));
    expect(submit).toBeDisabled();
  });

  it('pesan gagal dari server ditampilkan merah', async () => {
    setup(adminUser, {
      'POST /api/admin/classes/4/promote': {
        status: 422,
        body: { detail: { code: 'invalid_field', message: 'Gagal: Ada siswa yang bukan anggota aktif kelas ini', field: 'student_ids' } },
      },
    });
    const form = await openPromote();
    await within(form).findByRole('checkbox', { name: 'Ahmad (NIS11)' });
    fireEvent.change(within(form).getByLabelText('Kelas tujuan'), { target: { value: '5' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Proses kenaikan kelas' }));
    expect(await within(form).findByText('Gagal: Ada siswa yang bukan anggota aktif kelas ini')).toBeInTheDocument();
  });
});
