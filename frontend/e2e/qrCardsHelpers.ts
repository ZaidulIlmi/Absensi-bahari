// F-13: backend tiruan untuk S07 Kartu QR (API-10, API-15, API-14). PDF contoh dibuat dari
// backend/app/services/qr_cards.py dengan kode contoh "CONTOH-BUKAN-KARTU-ASLI-xxx" (bukan data siswa).
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

export const PDF = readFileSync(new URL('./fixtures/kartu-qr-contoh-4A.pdf', import.meta.url));

export const admin = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
const ani = { id: 1, full_name: 'Ani Lestari', nip: '1985', is_active: true };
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

function kelas(id: number, name: string, active: number) {
  return { id, name, grade: name[0], homeroom_teacher: ani, active_student_count: active, student_count: active, created_at: '2026-12-01T01:00:00Z' };
}

/** Pasang sesi admin dan jawaban API; kembalikan daftar URL PDF yang diminta. */
export async function mockQrCardsApi(page: Page, user: object = admin) {
  const pdfRequests: string[] = [];
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, user);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
  await page.route('**/api/admin/classes', (route) =>
    route.fulfill({ json: { items: [kelas(4, '4A', 10), kelas(5, '5B', 0)], total: 2 } }),
  );
  await page.route('**/api/admin/students?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const items =
      params.get('classroom_id') === '4'
        ? NAMES.map((full_name, i) => ({
            id: i + 1,
            nis: `2024${String(i + 1).padStart(3, '0')}`,
            full_name,
            classroom: { id: 4, name: '4A' },
            is_active: true,
            created_at: '2026-12-01T01:00:00Z',
          }))
        : [];
    return route.fulfill({ json: { items, total: items.length, limit: 200, offset: 0 } });
  });
  await page.route('**/api/admin/classes/*/qr-cards.pdf**', (route) => {
    const url = new URL(route.request().url());
    pdfRequests.push(url.pathname + url.search);
    const picked = url.searchParams.getAll('student_id');
    const name = picked.length ? `kartu-qr-4A-${picked.length}-siswa.pdf` : 'kartu-qr-4A.pdf';
    return route.fulfill({
      body: PDF,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'no-store',
        'X-Card-Count': String(picked.length || 10),
        'Access-Control-Expose-Headers': 'Content-Disposition, X-Card-Count',
      },
    });
  });
  return { pdfRequests };
}
