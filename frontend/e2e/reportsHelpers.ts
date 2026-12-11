// F-14: backend tiruan untuk S08 Laporan dan Rekap Kelas (API-39..43, API-34, API-37).
// Angka sama dengan src/test/reportFixtures.ts; berkas contoh dibuat dari backend/app/services/
// report_files.py dengan data sintetis ("Siswa Contoh …"), bukan data sekolah.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { reportClasses, sessionDetail, studentReport, teacherReport } from '../src/test/reportFixtures';

const XLSX = readFileSync(new URL('./fixtures/rekap-guru-contoh.xlsx', import.meta.url));
const PDF = readFileSync(new URL('./fixtures/rekap-siswa-contoh.pdf', import.meta.url));

export const admin = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
export const kepsek = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };
export const guru = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' };

function fileHeaders(name: string, type: string) {
  return {
    'Content-Type': type,
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'no-store',
    'Access-Control-Expose-Headers': 'Content-Disposition',
  };
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Pasang sesi dan jawaban API; kembalikan URL unduhan dan isi PATCH yang dikirim. */
export async function mockReportsApi(page: Page, user: object = admin) {
  const downloads: string[] = [];
  const patches: { url: string; body: unknown }[] = [];
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, user);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
  // Guru: paket tanpa internet tidak dipakai di layar ini.
  await page.route('**/api/teacher/offline-pack', (route) =>
    route.fulfill({ status: 409, json: { detail: { code: 'face_not_enrolled', message: 'Gagal: Wajah belum direkam' } } }),
  );
  await page.route('**/api/reports/classes', (route) =>
    route.fulfill({ json: user === guru ? { items: [reportClasses.items[0]] } : reportClasses }),
  );
  await page.route('**/api/reports/teachers**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/export')) {
      downloads.push(url.pathname + url.search);
      const format = url.searchParams.get('format');
      const name = `rekap-guru-2026-12-01_2026-12-05.${format}`;
      return route.fulfill({ body: format === 'pdf' ? PDF : XLSX, headers: fileHeaders(name, format === 'pdf' ? 'application/pdf' : XLSX_TYPE) });
    }
    return route.fulfill({ json: teacherReport({ single: url.searchParams.has('teacher_id') }) });
  });
  await page.route('**/api/reports/students**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/export')) {
      downloads.push(url.pathname + url.search);
      const format = url.searchParams.get('format');
      const name = `rekap-siswa-4A-2026-12.${format}`;
      return route.fulfill({ body: format === 'pdf' ? PDF : XLSX, headers: fileHeaders(name, format === 'pdf' ? 'application/pdf' : XLSX_TYPE) });
    }
    return route.fulfill({ json: studentReport({ empty: url.searchParams.get('month') === '2026-11' }) });
  });
  await page.route('**/api/student-sessions/12', (route) => route.fulfill({ json: sessionDetail }));
  await page.route('**/api/student-sessions/12/attendance/*', (route) => {
    const body = route.request().postDataJSON() as { status: string };
    patches.push({ url: new URL(route.request().url()).pathname, body });
    const id = Number(route.request().url().split('/').pop());
    const row = sessionDetail.students.find((s) => s.student_id === id);
    return route.fulfill({ json: { ...row, status: body.status, method: 'manual' } });
  });
  return { downloads, patches };
}
