// F-17 (SB9-NF-08, C300 3.6, D-51): satu sumber CSP dan header keamanan frontend.
// Dipakai oleh: vite.config.ts (<meta> di index.html hasil build + header `vite preview`),
// tes e2e, dan disalin apa adanya ke backend/deploy/nginx/sb9.conf.example (dicek headers.test.ts).
// File ini tanpa JSX/DOM supaya bisa dibaca konfigurasi Vite dan Playwright.

type Directives = Record<string, string[]>;

/** Semua sumber hanya dari domain sendiri. Alasan setiap pengecualian ditulis di sampingnya. */
const BASE_DIRECTIVES: Directives = {
  'default-src': ["'self'"],
  // onnxruntime-web menjalankan WebAssembly (F-11 absen tanpa internet). Tanpa 'unsafe-eval'.
  'script-src': ["'self'", "'wasm-unsafe-eval'"],
  // Tidak ada <style> atau atribut style sebaris; gaya React/Recharts lewat CSSOM (diizinkan CSP).
  'style-src': ["'self'"],
  // Logo, QR (data:), pratinjau foto dari kamera (blob:).
  'img-src': ["'self'", 'data:', 'blob:'],
  'font-src': ["'self'"],
  // API di domain sama (Nginx /api). Bila VITE_API_BASE_URL berupa alamat lengkap, asalnya ditambahkan.
  'connect-src': ["'self'"],
  'media-src': ["'self'", 'blob:'],
  // Service worker PWA (sw.js) dari domain sendiri.
  'worker-src': ["'self'"],
  // Pratinjau PDF kartu QR (S07) dari blob: di <iframe>.
  'frame-src': ["'self'", 'blob:'],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'manifest-src': ["'self'"],
  // Hanya berlaku sebagai header (diabaikan di <meta>): halaman tidak boleh dibingkai situs lain.
  // F-19 (D-53): 'self', bukan 'none' — Safari menerapkan aturan ini juga ke iframe blob: milik halaman
  // sendiri, sehingga pratinjau PDF kartu QR (S07) terblokir. Situs lain tetap tidak bisa membingkai.
  'frame-ancestors': ["'self'"],
};

/** Kamera dan lokasi hanya untuk domain sendiri (S03 absen, S04 pindai kartu); sisanya mati. */
export const PERMISSIONS_POLICY = 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=()';

function apiOrigin(apiBaseUrl: string | undefined): string | null {
  if (!apiBaseUrl || !/^https?:\/\//i.test(apiBaseUrl)) return null;
  try {
    return new URL(apiBaseUrl).origin;
  } catch {
    return null;
  }
}

export type CspOptions = {
  /** Nilai VITE_API_BASE_URL; relatif (`/api`) = domain sama. */
  apiBaseUrl?: string;
  /** Untuk <meta http-equiv>: tanpa frame-ancestors (tidak didukung di meta, browser memberi peringatan). */
  forMeta?: boolean;
};

/** SB9-NF-08: kebijakan CSP sebagai satu baris teks. */
export function contentSecurityPolicy({ apiBaseUrl, forMeta = false }: CspOptions = {}): string {
  const origin = apiOrigin(apiBaseUrl);
  return Object.entries(BASE_DIRECTIVES)
    .filter(([name]) => !(forMeta && name === 'frame-ancestors'))
    .map(([name, values]) => {
      const all = name === 'connect-src' && origin ? [...values, origin] : values;
      return `${name} ${all.join(' ')}`;
    })
    .join('; ');
}

/** Header yang dikirim server untuk berkas frontend (Nginx produksi, `vite preview`). HSTS dipasang Nginx. */
export function securityHeaders(options: Omit<CspOptions, 'forMeta'> = {}): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy(options),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN', // F-19: selaras dengan frame-ancestors 'self'
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': PERMISSIONS_POLICY,
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}
