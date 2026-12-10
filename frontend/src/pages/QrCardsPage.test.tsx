// F-13: S07 Kartu QR siswa (SB9-F-04, C200 Fitur 4 dan UC-04). API-10 kelas, API-15 siswa aktif,
// API-14 PDF. Pratinjau kartu + daftar siswa + unduh PDF per kelas atau siswa terpilih.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { saveFile } from '../lib/download';
import { adminUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { QrCardsPage } from './QrCardsPage';

vi.mock('../lib/download', () => ({ saveFile: vi.fn() }));

const teacher = { id: 1, full_name: 'Ani Lestari', nip: '1985', is_active: true };

function kelas(id: number, name: string, active: number) {
  return {
    id,
    name,
    grade: name[0],
    homeroom_teacher: teacher,
    active_student_count: active,
    student_count: active,
    created_at: '2026-12-01T01:00:00Z',
  };
}

const CLASSES = { items: [kelas(4, '4A', 10), kelas(5, '5B', 0)], total: 2 };
const NAMES = [
  'Ahmad Fauzi',
  'Bunga Citra',
  'Cahya Putri',
  'Dimas Anggara',
  'Eka Saputra',
  'Fajar Nugroho',
  'Gita Permata',
  'Hana Salsabila',
  'Ilham Maulana',
  'Jihan Aulia',
];
const STUDENTS = {
  items: NAMES.map((full_name, i) => ({
    id: i + 1,
    nis: `2024${String(i + 1).padStart(3, '0')}`,
    full_name,
    classroom: { id: 4, name: '4A' },
    is_active: true,
    created_at: '2026-12-01T01:00:00Z',
  })),
  total: 10,
  limit: 200,
  offset: 0,
};
const STUDENTS_PATH = '/api/admin/students?classroom_id=4&is_active=true&limit=200&offset=0';
const EMPTY_PATH = '/api/admin/students?classroom_id=5&is_active=true&limit=200&offset=0';

function pdfReply(name: string, count: number): MockReply {
  return {
    raw: '%PDF-1.4 kartu',
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${name}"`,
      'X-Card-Count': String(count),
    },
  };
}

function setup(extra: Parameters<typeof mockFetch>[0] = {}) {
  storeSession(adminUser);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: adminUser },
    'GET /api/admin/classes': { body: CLASSES },
    [`GET ${STUDENTS_PATH}`]: { body: STUDENTS },
    [`GET ${EMPTY_PATH}`]: { body: { items: [], total: 0, limit: 200, offset: 0 } },
    ...extra,
  });
  render(
    <MemoryRouter>
      <AuthProvider>
        <QrCardsPage />
      </AuthProvider>
    </MemoryRouter>,
  );
  return fetchMock;
}

async function chooseClass(value: string) {
  const select = await screen.findByLabelText('Kelas');
  await screen.findByRole('option', { name: '4A (10 siswa aktif)' });
  fireEvent.change(select, { target: { value } });
}

let created = 0;
const createObjectURL = vi.fn(() => `blob:kartu-${++created}`);
const revokeObjectURL = vi.fn();

beforeEach(() => {
  created = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(saveFile).mockClear();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
});

describe('S07 Kartu QR siswa', () => {
  it('judul, pilihan kelas dengan jumlah siswa aktif, petunjuk sebelum memilih', async () => {
    setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Kartu QR Siswa' })).toBeInTheDocument();
    await chooseClass('');
    expect(screen.getByRole('option', { name: '5B (0 siswa aktif)' })).toBeInTheDocument();
    expect(screen.getByText('Pilih kelas untuk melihat siswa dan contoh kartu.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cetak Kartu Kelas (PDF)' })).not.toBeInTheDocument();
  });

  it('memilih kelas: daftar siswa aktif, contoh kartu bertema sekolah, jumlah lembar A4', async () => {
    const { calls } = setup();
    await chooseClass('4');
    const list = await screen.findByRole('list', { name: 'Siswa aktif kelas 4A' });
    expect(within(list).getAllByRole('checkbox')).toHaveLength(10);
    expect(calls.some((c) => c.url.endsWith(STUDENTS_PATH))).toBe(true);

    const card = screen.getByRole('figure', { name: 'Contoh kartu' });
    expect(within(card).getByText('SD BAHARI MUHAMMADIYAH 9')).toBeInTheDocument();
    expect(within(card).getByText('KARTU PRESENSI SISWA')).toBeInTheDocument();
    expect(within(card).getByText('Ahmad Fauzi')).toBeInTheDocument();
    expect(within(card).getByText('NIS 2024001')).toBeInTheDocument();
    expect(within(card).getByText('Kelas 4A')).toBeInTheDocument();
    expect(screen.getByText('10 kartu = 2 lembar A4 (8 kartu per lembar, ukuran KTP).')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cetak Kartu Kelas (PDF)' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cetak Kartu Terpilih (0)' })).toBeDisabled();
  });

  it('UC-04 2a: kelas tanpa siswa aktif → pesan dan tombol cetak tidak aktif', async () => {
    const { calls } = setup();
    await chooseClass('5');
    expect(await screen.findByText(/Belum ada data siswa pada kelas ini/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cetak Kartu Kelas (PDF)' })).toBeDisabled();
    expect(calls.some((c) => c.url.includes('qr-cards.pdf'))).toBe(false);
  });

  it('cetak kartu kelas: PDF diunduh, pesan berhasil, pratinjau PDF dan tautan unduh ulang', async () => {
    const { calls } = setup({ 'GET /api/admin/classes/4/qr-cards.pdf': pdfReply('kartu-qr-4A.pdf', 10) });
    await chooseClass('4');
    fireEvent.click(await screen.findByRole('button', { name: 'Cetak Kartu Kelas (PDF)' }));

    expect(await screen.findByText('Berhasil: 10 kartu (2 lembar A4) siap dicetak. Berkas kartu-qr-4A.pdf diunduh.')).toBeInTheDocument();
    const pdfCall = calls.find((c) => c.url.includes('qr-cards.pdf'));
    expect(pdfCall?.headers.authorization).toBe('Bearer token-tersimpan');
    expect(saveFile).toHaveBeenCalledWith('blob:kartu-1', 'kartu-qr-4A.pdf');
    const link = screen.getByRole('link', { name: 'Unduh lagi kartu-qr-4A.pdf' });
    expect(link).toHaveAttribute('href', 'blob:kartu-1');
    expect(link).toHaveAttribute('download', 'kartu-qr-4A.pdf');
    expect(screen.getByTitle('Pratinjau PDF kartu QR')).toHaveAttribute('src', 'blob:kartu-1');
  });

  it('cetak kartu terpilih (kartu pengganti): student_id berulang, "Pilih semua" bisa dibatalkan', async () => {
    const { calls } = setup({
      'GET /api/admin/classes/4/qr-cards.pdf?student_id=2&student_id=4': pdfReply('kartu-qr-4A-2-siswa.pdf', 2),
    });
    await chooseClass('4');
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Pilih Bunga Citra' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pilih Dimas Anggara' }));
    const card = screen.getByRole('figure', { name: 'Contoh kartu' });
    expect(within(card).getByText('Bunga Citra')).toBeInTheDocument();

    const all = screen.getByRole('checkbox', { name: 'Pilih semua (10)' });
    fireEvent.click(all);
    expect(screen.getByRole('button', { name: 'Cetak Kartu Terpilih (10)' })).toBeEnabled();
    fireEvent.click(all);
    expect(screen.getByRole('button', { name: 'Cetak Kartu Terpilih (0)' })).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Pilih Dimas Anggara' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pilih Bunga Citra' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cetak Kartu Terpilih (2)' }));
    expect(await screen.findByText(/Berhasil: 2 kartu \(1 lembar A4\)/)).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/qr-cards.pdf?student_id=2&student_id=4'))).toBe(true);
    expect(saveFile).toHaveBeenCalledWith('blob:kartu-1', 'kartu-qr-4A-2-siswa.pdf');
  });

  it('server menolak: pesan merah dari server, tidak ada unduhan', async () => {
    setup({
      'GET /api/admin/classes/4/qr-cards.pdf': {
        status: 422,
        body: { detail: { code: 'no_students', message: 'Gagal: Tidak ada data siswa pada kelas yang dipilih' } },
      },
    });
    await chooseClass('4');
    fireEvent.click(await screen.findByRole('button', { name: 'Cetak Kartu Kelas (PDF)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Tidak ada data siswa pada kelas yang dipilih');
    expect(saveFile).not.toHaveBeenCalled();
    expect(screen.queryByTitle('Pratinjau PDF kartu QR')).not.toBeInTheDocument();
  });

  it('tombol tidak aktif selama PDF dibuat; ganti kelas membuang PDF lama dari memori', async () => {
    let release: (reply: MockReply) => void = () => undefined;
    setup({
      'GET /api/admin/classes/4/qr-cards.pdf': () => new Promise<MockReply>((resolve) => (release = resolve)),
    });
    await chooseClass('4');
    fireEvent.click(await screen.findByRole('button', { name: 'Cetak Kartu Kelas (PDF)' }));
    expect(await screen.findByRole('button', { name: 'Membuat PDF…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cetak Kartu Terpilih (0)' })).toBeDisabled();
    release(pdfReply('kartu-qr-4A.pdf', 10));
    await screen.findByTitle('Pratinjau PDF kartu QR');

    fireEvent.change(screen.getByLabelText('Kelas'), { target: { value: '5' } });
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:kartu-1'));
    expect(screen.queryByTitle('Pratinjau PDF kartu QR')).not.toBeInTheDocument();
  });

  it('daftar kelas gagal dimuat: pesan gagal', async () => {
    storeSession(adminUser);
    mockFetch({
      'GET /api/auth/me': { body: adminUser },
      'GET /api/admin/classes': 'network-error',
    });
    render(
      <MemoryRouter>
        <AuthProvider>
          <QrCardsPage />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Tidak dapat terhubung ke server');
  });
});
