// F-16: backend tiruan API-45/46 peringkat datang paling awal. Angka sama dengan
// src/test/earlyFixtures.ts; berkas contoh dibuat dari backend/app/services/report_files.py
// (`early_xlsx`, `early_pdf`) dengan data sintetis ("Guru/Siswa Contoh …"), bukan data sekolah.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { earlyReport, ME_GITA } from '../src/test/earlyFixtures';

const XLSX = readFileSync(new URL('./fixtures/paling-awal-guru-contoh.xlsx', import.meta.url));
const PDF = readFileSync(new URL('./fixtures/paling-awal-siswa-contoh.pdf', import.meta.url));
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ROOMS: Record<string, string> = { '4': '4A', '5': '5B', '7': '4A' };

/** Pasang API-45/46; `guru` = jawaban untuk peran Guru (peringkat guru hanya `me`). */
export async function mockEarlyApi(page: Page, options: { guru?: boolean } = {}) {
  const requests: string[] = [];
  await page.route('**/api/reports/early-arrivals**', (route) => {
    const url = new URL(route.request().url());
    requests.push(url.pathname + url.search);
    const q = url.searchParams;
    const asked = q.get('type');
    const type = asked === 'student' || asked === 'employee' ? asked : 'teacher';
    if (url.pathname.endsWith('/export')) {
      const format = q.get('format');
      const label = { teacher: 'guru', employee: 'karyawan', student: 'siswa' }[type];
      const name = `paling-awal-${label}-2026-12-01_2026-12-04.${format}`;
      return route.fulfill({
        body: format === 'pdf' ? PDF : XLSX,
        headers: {
          'Content-Type': format === 'pdf' ? 'application/pdf' : XLSX_TYPE,
          'Content-Disposition': `attachment; filename="${name}"`,
          'Cache-Control': 'no-store',
          'Access-Control-Expose-Headers': 'Content-Disposition',
        },
      });
    }
    const id = q.get('classroom_id');
    const period = (q.get('period') ?? 'month') as 'week' | 'month' | 'semester';
    return route.fulfill({
      json: earlyReport({
        type,
        period,
        limit: Number(q.get('limit') ?? 10),
        classroom: id ? { id: Number(id), name: ROOMS[id] ?? id } : null,
        empty: q.get('month') === '2026-10',
        guru: options.guru && type === 'teacher',
        me: options.guru && type === 'teacher' ? ME_GITA : null,
      }),
    });
  });
  return { requests };
}
