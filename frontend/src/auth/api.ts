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

/** Panggil `/api${path}`. Melempar ApiError bila gagal (termasuk tidak ada internet). */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, token, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  // F-06: FormData (unggah berkas) dikirim apa adanya; browser mengisi Content-Type multipart.
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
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

  const text = await response.text();
  let payload: unknown = undefined;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) throw errorFrom(response.status, payload);
  return payload as T;
}
