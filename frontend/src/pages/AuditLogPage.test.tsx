// F-04: halaman Log Audit (SB9-NF-07) — tabel 25 baris dari API-22, filter, hanya baca.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { adminUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { AuditLogPage } from './AuditLogPage';

afterEach(() => vi.unstubAllGlobals());

const ACTIONS = [
  { action: 'login_success', label: 'Masuk berhasil' },
  { action: 'login_failed', label: 'Masuk gagal' },
];

function item(id: number, overrides: object = {}) {
  return {
    id,
    created_at: '2026-01-05T02:03:04Z',
    action: 'login_success',
    action_label: 'Masuk berhasil',
    actor: { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin' },
    detail: { ip: '10.0.0.1', user_agent: 'Mozilla/5.0' },
    ...overrides,
  };
}

function page(items: object[], total = items.length, offset = 0) {
  return { body: { items, total, limit: 25, offset, timezone: 'Asia/Jakarta', actions: ACTIONS } };
}

/** Jawaban API-22 berdasarkan query string. */
function mockAudit(handler: (params: URLSearchParams) => MockReply) {
  const routes: Record<string, MockReply> = { 'GET /api/auth/me': { body: adminUser } };
  const fetchMock = mockFetch(routes);
  fetchMock.fn.mockImplementation(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), 'http://localhost');
    fetchMock.calls.push({
      method: init.method ?? 'GET',
      url: url.pathname + url.search,
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: undefined,
    });
    const reply = url.pathname === '/api/admin/audit-logs' ? handler(url.searchParams) : routes[`GET ${url.pathname}`];
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  });
  return fetchMock;
}

const auditCalls = (calls: { url: string }[]) =>
  calls.filter((c) => c.url.startsWith('/api/admin/audit-logs')).map((c) => new URL(c.url, 'http://x').searchParams);

function renderPage() {
  storeSession(adminUser);
  return render(
    <AuthProvider>
      <MemoryRouter>
        <AuditLogPage />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('Log Audit', () => {
  it('judul, keterangan tidak bisa diubah, dan memuat 25 baris pertama', async () => {
    const { calls } = mockAudit(() => page([item(1)]));
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Log Audit' })).toBeInTheDocument();
    expect(screen.getByText(/tidak bisa diubah atau dihapus/)).toBeInTheDocument();
    await screen.findByText('Admin TU');
    const params = auditCalls(calls)[0];
    expect(params.get('limit')).toBe('25');
    expect(params.get('offset')).toBe('0');
    expect(calls.find((c) => c.url.startsWith('/api/admin/audit-logs'))?.headers.authorization).toBe(
      'Bearer token-tersimpan',
    );
  });

  it('baris berisi waktu WIB, pengguna, aktivitas, dan rincian', async () => {
    mockAudit(() =>
      page([
        item(2, {
          action: 'login_failed',
          action_label: 'Masuk gagal',
          actor: null,
          detail: { username: 'orang.asing', reason: 'unknown_user', ip: '10.0.0.9' },
        }),
        item(1),
      ]),
    );
    renderPage();
    const table = await screen.findByRole('table', { name: /Catatan aktivitas/ });
    await within(table).findByText('Masuk gagal'); // tunggu data, bukan baris "Memuat…"
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('05/01/2026 09.03.04 WIB');
    expect(rows[0]).toHaveTextContent('Tidak dikenal');
    expect(rows[0]).toHaveTextContent('Masuk gagal');
    expect(rows[0]).toHaveTextContent('Username dicoba: orang.asing');
    expect(rows[0]).toHaveTextContent('Alasan: username/NIP tidak terdaftar');
    expect(rows[0].querySelector('svg[data-icon="danger"]')).not.toBeNull();
    expect(rows[1]).toHaveTextContent('Admin TU');
    expect(rows[1]).toHaveTextContent('admin');
    expect(rows[1]).toHaveTextContent('IP: 10.0.0.1');
  });

  it('tidak ada tombol ubah atau hapus', async () => {
    mockAudit(() => page([item(1)]));
    renderPage();
    await screen.findByText('Admin TU');
    // "Hapus filter" hanya mengosongkan isian filter, bukan menghapus catatan.
    const buttons = screen.getAllByRole('button').map((b) => b.textContent ?? '');
    expect(buttons.filter((t) => /hapus|ubah|edit/i.test(t) && t !== 'Hapus filter')).toEqual([]);
  });

  it('filter dikirim ke server dan kembali ke halaman 1', async () => {
    const { calls } = mockAudit(() => page([item(1)]));
    renderPage();
    await screen.findByText('Admin TU');
    fireEvent.change(screen.getByLabelText('Jenis aktivitas'), { target: { value: 'login_failed' } });
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2026-01-31' } });
    fireEvent.change(screen.getByLabelText('Cari pengguna atau rincian'), { target: { value: 'budi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Terapkan filter' }));
    await waitFor(() => expect(auditCalls(calls)).toHaveLength(2));
    const params = auditCalls(calls)[1];
    expect(params.get('action')).toBe('login_failed');
    expect(params.get('date_from')).toBe('2026-01-01');
    expect(params.get('date_to')).toBe('2026-01-31');
    expect(params.get('q')).toBe('budi');
    expect(params.get('offset')).toBe('0');
  });

  it('pilihan jenis aktivitas dari server, ditambah "Semua aktivitas"', async () => {
    mockAudit(() => page([item(1)]));
    renderPage();
    await screen.findByText('Admin TU');
    const options = within(screen.getByLabelText('Jenis aktivitas'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual(['Semua aktivitas', 'Masuk berhasil', 'Masuk gagal']);
  });

  it('hapus filter mengosongkan isian dan memuat ulang', async () => {
    const { calls } = mockAudit(() => page([item(1)]));
    renderPage();
    await screen.findByText('Admin TU');
    fireEvent.change(screen.getByLabelText('Cari pengguna atau rincian'), { target: { value: 'budi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Terapkan filter' }));
    await waitFor(() => expect(auditCalls(calls)).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus filter' }));
    await waitFor(() => expect(auditCalls(calls)).toHaveLength(3));
    expect(auditCalls(calls)[2].get('q')).toBeNull();
    expect(screen.getByLabelText('Cari pengguna atau rincian')).toHaveValue('');
  });

  it('tanggal awal setelah tanggal akhir: ditolak tanpa memanggil server', async () => {
    const { calls } = mockAudit(() => page([item(1)]));
    renderPage();
    await screen.findByText('Admin TU');
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-02-02' } });
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2026-02-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Terapkan filter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Gagal: Tanggal awal harus sebelum atau sama dengan tanggal akhir',
    );
    expect(auditCalls(calls)).toHaveLength(1);
  });

  it('halaman berikutnya meminta offset 25', async () => {
    const { calls } = mockAudit((params) => {
      const offset = Number(params.get('offset'));
      const count = offset === 0 ? 25 : 5;
      return page(
        Array.from({ length: count }, (_, i) => item(offset + i + 1)),
        30,
        offset,
      );
    });
    renderPage();
    expect(await screen.findByText('Menampilkan 1–25 dari 30')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(await screen.findByText('Menampilkan 26–30 dari 30')).toBeInTheDocument();
    expect(auditCalls(calls)[1].get('offset')).toBe('25');
  });

  it('tidak ada data cocok', async () => {
    mockAudit(() => page([]));
    renderPage();
    expect(await screen.findByText('Belum ada catatan yang cocok dengan filter')).toBeInTheDocument();
  });

  it('server menolak: pesan merah', async () => {
    mockAudit(() => ({
      status: 403,
      body: { detail: { code: 'forbidden', message: 'Gagal: Anda tidak memiliki akses ke fitur ini' } },
    }));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Anda tidak memiliki akses ke fitur ini');
  });
});
