// F-17 (SB9-NF-08, C300 3.6): CSP dan header keamanan frontend dari satu sumber.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { contentSecurityPolicy, PERMISSIONS_POLICY, securityHeaders } from './headers';

const NGINX = readFileSync(resolve(__dirname, '../../../backend/deploy/nginx/sb9.conf.example'), 'utf-8');

function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split(';').map((part) => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name, values] as const;
    }),
  );
}

describe('Content-Security-Policy', () => {
  it('hanya mengizinkan sumber dari domain sendiri', () => {
    const csp = directives(contentSecurityPolicy());
    expect(csp.get('default-src')).toEqual(["'self'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'self'"]);
    expect(csp.get('form-action')).toEqual(["'self'"]);
    // F-19: 'self' (bukan 'none'): Safari menerapkan frame-ancestors halaman ke iframe blob: pratinjau PDF S07.
    expect(csp.get('frame-ancestors')).toEqual(["'self'"]);
    expect(csp.get('connect-src')).toEqual(["'self'"]);
    for (const [name, values] of csp) {
      for (const value of values) {
        expect(value, `${name} tidak boleh memakai sumber bebas`).not.toMatch(/^(\*|https?:|wss?:)$/);
      }
    }
  });

  it('tanpa skrip/gaya sebaris dan tanpa eval; wasm onnxruntime tetap boleh', () => {
    const policy = contentSecurityPolicy();
    expect(policy).not.toContain("'unsafe-inline'");
    expect(policy).not.toContain("'unsafe-eval'");
    expect(directives(policy).get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(directives(policy).get('style-src')).toEqual(["'self'"]);
  });

  it('pratinjau PDF kartu (blob:) dan gambar data:/blob: tetap boleh', () => {
    const csp = directives(contentSecurityPolicy());
    expect(csp.get('frame-src')).toEqual(["'self'", 'blob:']);
    expect(csp.get('img-src')).toEqual(["'self'", 'data:', 'blob:']);
  });

  it('versi meta tidak memuat frame-ancestors (diabaikan browser di <meta>)', () => {
    const meta = contentSecurityPolicy({ forMeta: true });
    expect(meta).not.toContain('frame-ancestors');
    expect(meta).toContain("default-src 'self'");
  });

  it('API di domain lain: hanya asal API itu yang ditambahkan ke connect-src', () => {
    const csp = directives(contentSecurityPolicy({ apiBaseUrl: 'https://api.sdbahari9.sch.id/api' }));
    expect(csp.get('connect-src')).toEqual(["'self'", 'https://api.sdbahari9.sch.id']);
    expect(directives(contentSecurityPolicy({ apiBaseUrl: '/api' })).get('connect-src')).toEqual(["'self'"]);
    expect(directives(contentSecurityPolicy({ apiBaseUrl: 'bukan alamat' })).get('connect-src')).toEqual(["'self'"]);
    expect(directives(contentSecurityPolicy({ apiBaseUrl: 'https://' })).get('connect-src')).toEqual(["'self'"]);
  });
});

describe('header keamanan', () => {
  it('kamera dan lokasi hanya untuk domain sendiri (absen S03), sisanya mati', () => {
    expect(PERMISSIONS_POLICY).toContain('camera=(self)');
    expect(PERMISSIONS_POLICY).toContain('geolocation=(self)');
    expect(PERMISSIONS_POLICY).toContain('microphone=()');
  });

  it('berisi CSP, nosniff, tolak dibingkai, tanpa Referer', () => {
    const headers = securityHeaders();
    expect(headers['Content-Security-Policy']).toBe(contentSecurityPolicy());
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('SAMEORIGIN');
    expect(headers['Referrer-Policy']).toBe('no-referrer');
    expect(headers['Permissions-Policy']).toBe(PERMISSIONS_POLICY);
    expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin');
  });

  it('sama persis dengan contoh Nginx produksi (backend/deploy/nginx)', () => {
    for (const [name, value] of Object.entries(securityHeaders())) {
      expect(NGINX, `${name} di Nginx harus sama`).toContain(`add_header ${name} "${value}" always;`);
    }
    expect(NGINX).toContain('add_header Strict-Transport-Security');
  });
});
