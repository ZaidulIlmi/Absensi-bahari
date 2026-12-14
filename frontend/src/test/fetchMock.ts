// Tiruan fetch untuk tes: daftar jawaban per "METHOD /path".
import { vi } from 'vitest';

export interface MockReply {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
  /** F-13: isi mentah (mis. PDF) dikirim apa adanya, bukan JSON. */
  raw?: BodyInit;
}

type Handler = MockReply | ((init: RequestInit) => MockReply | Promise<MockReply>) | 'network-error';

export interface FetchCall {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

export function mockFetch(routes: Record<string, Handler>) {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = Object.fromEntries(new Headers(init.headers).entries());
    const body =
      init.body instanceof FormData ? init.body : init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, headers, body });
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const handler = routes[`${method} ${path}`];
    if (handler === undefined) throw new Error(`fetch tak terduga: ${method} ${path}`);
    if (handler === 'network-error') throw new TypeError('Failed to fetch');
    const reply = typeof handler === 'function' ? await handler(init) : handler;
    if (reply.raw !== undefined) {
      return new Response(reply.raw, { status: reply.status ?? 200, headers: reply.headers });
    }
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { 'Content-Type': 'application/json', ...reply.headers },
    });
  });
  vi.stubGlobal('fetch', fn);
  return { fn, calls };
}

export const adminUser = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null } as const;
export const guruUser = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' } as const;
export const kepsekUser = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null } as const;
export const karyawanUser = { id: 4, username: 'pak.rudi', full_name: 'Rudi Hartono', role: 'karyawan', nip: '1234567' } as const;

export function loginReply(user: { role: string }) {
  return { status: 200, body: { access_token: `token-${user.role}`, token_type: 'bearer', expires_in: 28800, user } };
}

/** Simpan sesi seolah pengguna sudah login sebelumnya. */
export function storeSession(user: object, token = 'token-tersimpan', expiresInMs = 60 * 60 * 1000) {
  window.localStorage.setItem('sb9-auth', JSON.stringify({ token, expiresAt: Date.now() + expiresInMs, user }));
}
