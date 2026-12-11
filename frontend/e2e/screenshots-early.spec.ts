// Tangkapan layar F-16 (S05 kartu paling awal, S08 tab Paling Awal, S02 kelas wali), terang + gelap,
// komputer + HP. Hanya jalan bila diminta: SCREENSHOTS=1. Data tiruan (src/test/earlyFixtures.ts).
import { expect, test } from '@playwright/test';
import { teacherMe } from '../src/test/teacherFixtures';
import { kepsek, mockDashboardApi } from './dashboardHelpers';
import { mockEarlyApi } from './earlyHelpers';
import { guru, mockReportsApi } from './reportsHelpers';

const OUT = '../docs/frontend/img';
const sizes = [
  { name: 'komputer', width: 1280, height: 900 },
  { name: 'hp', width: 390, height: 844 },
] as const;

test.describe('tangkapan layar F-16', () => {
  test.skip(!process.env.SCREENSHOTS, 'jalankan dengan SCREENSHOTS=1');

  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      test(`F-16 ${scheme} ${size.name}`, async ({ browser }) => {
        const label = scheme === 'light' ? 'terang' : 'gelap';
        const context = await browser.newContext({
          serviceWorkers: 'block',
          colorScheme: scheme,
          viewport: { width: size.width, height: size.height },
          locale: 'id-ID',
          timezoneId: 'Asia/Jakarta',
        });
        const shot = (page: import('@playwright/test').Page, name: string) =>
          page.screenshot({ path: `${OUT}/f16-${name}-${label}-${size.name}.png`, fullPage: true });

        const admin = await context.newPage();
        await mockDashboardApi(admin, kepsek);
        await mockReportsApi(admin, kepsek);
        await admin.goto('/dashboard');
        const cards = admin.getByRole('region', { name: '5 Guru Paling Awal' });
        await expect(cards.getByRole('listitem')).toHaveCount(5);
        await cards.scrollIntoViewIfNeeded();
        await shot(admin, 's05-paling-awal');

        await admin.goto('/laporan?tab=paling-awal');
        await expect(admin.getByTestId('grafik-paling-awal').locator('.recharts-bar-rectangle')).toHaveCount(5);
        await shot(admin, 's08-paling-awal-guru');
        await admin.getByLabel('Jenis peringkat').selectOption('student');
        await expect(admin.getByText(/Jam siswa = jam guru memindai kartu/)).toBeVisible();
        await expect(admin.getByTestId('grafik-paling-awal').locator('.recharts-bar-rectangle')).toHaveCount(4);
        await shot(admin, 's08-paling-awal-siswa');
        await admin.close();

        const teacher = await context.newPage();
        await mockReportsApi(teacher, guru);
        await teacher.route('**/api/teacher/me', (route) => route.fulfill({ json: teacherMe() }));
        await mockEarlyApi(teacher, { guru: true });
        await teacher.goto('/guru');
        await expect(teacher.getByRole('list', { name: 'Siswa paling awal kelas 4A' }).getByRole('listitem')).toHaveCount(3);
        await shot(teacher, 's02-paling-awal');
        await context.close();
      });
    }
  }
});
