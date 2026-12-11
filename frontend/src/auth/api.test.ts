// F-03: pemanggil API — token Bearer, pesan error bahasa Indonesia (SDBM-UI-03).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetchMock';
import { ApiError, apiDownload, apiRequest, filenameFrom } from './api';

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    return error as ApiError;
  }
  throw new Error('seharusnya gagal');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('apiRequest', () => {
  it('memanggil /api + path dengan JSON dan token Bearer', async () => {
    const { calls } = mockFetch({ 'POST /api/contoh': { body: { ok: true } } });
    const result = await apiRequest<{ ok: boolean }>('/contoh', { method: 'POST', body: { a: 1 }, token: 'abc' });
    expect(result).toEqual({ ok: true });
    expect(calls[0].headers.authorization).toBe('Bearer abc');
    expect(calls[0].headers['content-type']).toBe('application/json');
    expect(calls[0].body).toEqual({ a: 1 });
  });

  it('F-06: FormData dikirim apa adanya tanpa Content-Type JSON (unggah berkas)', async () => {
    const { calls } = mockFetch({ 'POST /api/unggah': { body: { ok: true } } });
    const form = new FormData();
    form.append('file', new File(['nis,nama,kelas'], 'siswa.csv', { type: 'text/csv' }));
    await apiRequest('/unggah', { method: 'POST', body: form, token: 'abc' });
    expect(calls[0].body).toBeInstanceOf(FormData);
    expect(calls[0].headers['content-type']).toBeUndefined();
    expect(calls[0].headers.authorization).toBe('Bearer abc');
  });

  it('tanpa token tidak mengirim Authorization', async () => {
    const { calls } = mockFetch({ 'GET /api/contoh': { body: {} } });
    await apiRequest('/contoh');
    expect(calls[0].headers.authorization).toBeUndefined();
  });

  it('error server {code, message} diteruskan apa adanya', async () => {
    mockFetch({
      'POST /api/auth/login': {
        status: 401,
        body: { detail: { code: 'invalid_credentials', message: 'Gagal: Username/NIP atau kata sandi salah' } },
      },
    });
    const error = await failure(apiRequest('/auth/login', { method: 'POST', body: {} }));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(401);
    expect(error.code).toBe('invalid_credentials');
    expect(error.message).toBe('Gagal: Username/NIP atau kata sandi salah');
  });

  it('F-05: kolom yang salah (`field`) ikut diteruskan', async () => {
    mockFetch({
      'POST /api/admin/teachers': {
        status: 409,
        body: { detail: { code: 'duplicate', message: 'Gagal: NIP sudah terdaftar', field: 'nip' } },
      },
    });
    const error = await failure(apiRequest('/admin/teachers', { method: 'POST', body: {} }));
    expect(error.field).toBe('nip');
    expect(error.message).toBe('Gagal: NIP sudah terdaftar');
  });

  it('F-17: 422 seragam dari server ditampilkan apa adanya dengan kolomnya', async () => {
    mockFetch({
      'POST /api/admin/classes': {
        status: 422,
        body: {
          detail: { code: 'invalid_field', message: 'Gagal: Isian terlalu panjang (maks. 1000 karakter)', field: 'name' },
        },
      },
    });
    const error = await failure(apiRequest('/admin/classes', { method: 'POST', body: {} }));
    expect(error.code).toBe('invalid_field');
    expect(error.field).toBe('name');
    expect(error.message).toBe('Gagal: Isian terlalu panjang (maks. 1000 karakter)');
  });

  it('error validasi 422 bentuk lama (daftar) tetap diberi pesan umum', async () => {
    mockFetch({ 'POST /api/x': { status: 422, body: { detail: [{ msg: 'Field required' }] } } });
    const error = await failure(apiRequest('/x', { method: 'POST' }));
    expect(error.code).toBe('validation_error');
    expect(error.message).toBe('Gagal: Data yang diisi belum lengkap atau belum benar');
  });

  it('jawaban bukan JSON diberi pesan dengan kode status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>502</html>', { status: 502 })));
    const error = await failure(apiRequest('/x'));
    expect(error.status).toBe(502);
    expect(error.message).toBe('Gagal: Terjadi kesalahan di server (kode 502)');
  });

  it('tidak ada internet: pesan koneksi', async () => {
    mockFetch({ 'GET /api/x': 'network-error' });
    const error = await failure(apiRequest('/x'));
    expect(error.code).toBe('network_error');
    expect(error.status).toBe(0);
    expect(error.message).toBe('Gagal: Tidak dapat terhubung ke server. Periksa internet lalu coba lagi');
  });

  it('server terlalu lama: dibatalkan dengan pesan batas waktu', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          }),
      ),
    );
    const error = await failure(apiRequest('/x', { timeoutMs: 20 }));
    expect(error.code).toBe('timeout');
    expect(error.message).toBe('Gagal: Server tidak menjawab, coba lagi');
  });

  it('jawaban 204 tanpa isi menghasilkan undefined', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
    await expect(apiRequest('/x')).resolves.toBeUndefined();
  });
});

describe('apiDownload (F-13: berkas PDF kartu QR)', () => {
  const PDF = '%PDF-1.4 kartu';

  it('mengembalikan isi berkas, nama dari Content-Disposition, dan header', async () => {
    const { calls } = mockFetch({
      'GET /api/admin/classes/1/qr-cards.pdf': {
        raw: PDF,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="kartu-qr-4A.pdf"',
          'X-Card-Count': '10',
        },
      },
    });
    const file = await apiDownload('/admin/classes/1/qr-cards.pdf', { token: 'abc' });
    expect(calls[0].headers.authorization).toBe('Bearer abc');
    expect(calls[0].headers.accept).toBe('application/pdf, application/json');
    expect(file.filename).toBe('kartu-qr-4A.pdf');
    expect(file.headers.get('X-Card-Count')).toBe('10');
    expect(file.blob.type).toBe('application/pdf');
    expect(await file.blob.text()).toBe(PDF);
  });

  it('error server JSON diteruskan sebagai ApiError', async () => {
    mockFetch({
      'GET /api/x.pdf': {
        status: 422,
        body: { detail: { code: 'no_students', message: 'Gagal: Tidak ada data siswa pada kelas yang dipilih' } },
      },
    });
    const error = await failure(apiDownload('/x.pdf'));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('no_students');
    expect(error.message).toBe('Gagal: Tidak ada data siswa pada kelas yang dipilih');
  });

  it('tidak ada internet: pesan koneksi', async () => {
    mockFetch({ 'GET /api/x.pdf': 'network-error' });
    const error = await failure(apiDownload('/x.pdf'));
    expect(error.code).toBe('network_error');
  });

  it('nama berkas: tanda kutip, tanpa kutip, filename* UTF-8, atau tidak ada', () => {
    expect(filenameFrom('attachment; filename="kartu-qr-4A.pdf"')).toBe('kartu-qr-4A.pdf');
    expect(filenameFrom('attachment; filename=kartu.pdf')).toBe('kartu.pdf');
    expect(filenameFrom("attachment; filename*=UTF-8''kartu%20QR.pdf")).toBe('kartu QR.pdf');
    expect(filenameFrom('attachment')).toBeNull();
    expect(filenameFrom(null)).toBeNull();
    expect(filenameFrom('attachment; filename="../../rahasia.pdf"')).toBe('rahasia.pdf');
  });
});
