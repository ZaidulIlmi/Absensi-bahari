// F-03: pemanggil API backend. Semua pesan error berbahasa Indonesia dan siap ditampilkan
// (SDBM-UI-03). Bentuk error server: {"detail": {"code", "message", "field"?}} — docs/backend/api.md.

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

const DEFAULT_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** F-05: kolom formulir yang salah, bila server menyebutkannya (mis. "nip"). */
  readonly field?: string;

  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
  timeoutMs?: number;
}

function errorFrom(status: number, payload: unknown): ApiError {
  const detail = (payload as { detail?: unknown } | null)?.detail;
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const { code, message, field } = detail as { code?: unknown; message?: unknown; field?: unknown };
    if (typeof code === 'string' && typeof message === 'string') {
      return new ApiError(status, code, message, typeof field === 'string' ? field : undefined);
    }
  }
  if (status === 422) {
    return new ApiError(status, 'validation_error', 'Gagal: Data yang diisi belum lengkap atau belum benar');
  }
  return new ApiError(status, 'server_error', `Gagal: Terjadi kesalahan di server (kode ${status})`);
}

/** Kirim permintaan; gagal jaringan/batas waktu → ApiError dengan pesan bahasa Indonesia. */
async function send(path: string, options: RequestOptions, accept: string): Promise<Response> {
  const { method = 'GET', body, token, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const headers: Record<string, string> = { Accept: accept };
  // F-06: FormData (unggah berkas) dikirim apa adanya; browser mengisi Content-Type multipart.
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw new ApiError(0, 'timeout', 'Gagal: Server tidak menjawab, coba lagi');
    }
    throw new ApiError(0, 'network_error', 'Gagal: Tidak dapat terhubung ke server. Periksa internet lalu coba lagi');
  } finally {
    clearTimeout(timer);
  }
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Panggil `/api${path}`. Melempar ApiError bila gagal (termasuk tidak ada internet). */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options, 'application/json');
  const payload = await readJson(response);
  if (!response.ok) throw errorFrom(response.status, payload);
  return payload as T;
}

export interface DownloadedFile {
  blob: Blob;
  /** Nama dari header Content-Disposition (tanpa folder), atau null. */
  filename: string | null;
  headers: Headers;
}

/** F-13: nama berkas dari Content-Disposition; bagian folder dibuang. */
export function filenameFrom(disposition: string | null): string | null {
  if (!disposition) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition);
  const plain = /filename\s*=\s*"([^"]*)"|filename\s*=\s*([^;]+)/i.exec(disposition);
  let name: string | undefined;
  if (encoded) {
    try {
      name = decodeURIComponent(encoded[1].trim());
    } catch {
      name = undefined;
    }
  }
  name ??= plain ? (plain[1] ?? plain[2]).trim() : undefined;
  const base = name?.split(/[\\/]/).pop();
  return base ? base : null;
}

/** F-13: unduh berkas (mis. PDF kartu QR, API-14). Error server tetap JSON → ApiError. */
export async function apiDownload(path: string, options: RequestOptions = {}): Promise<DownloadedFile> {
  const response = await send(path, options, 'application/pdf, application/json');
  if (!response.ok) throw errorFrom(response.status, await readJson(response));
  return {
    blob: await response.blob(),
    filename: filenameFrom(response.headers.get('Content-Disposition')),
    headers: response.headers,
  };
}
