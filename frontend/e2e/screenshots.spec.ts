// Tangkapan layar terang + gelap untuk docs/frontend (AGENTS.md bagian 5).
// Hanya jalan bila diminta: `npm run screenshots` (SCREENSHOTS=1).
import { test } from '@playwright/test';

const OUT = '../docs/frontend/img';

const sizes = [
  { name: 'komputer', width: 1280, height: 900 },
  { name: 'hp', width: 390, height: 844 },
] as const;

test.describe('tangkapan layar dokumentasi', () => {
  test.skip(!process.env.SCREENSHOTS, 'jalankan dengan SCREENSHOTS=1');

  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      test(`F-01 kerangka ${scheme} ${size.name}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/');
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f01-kerangka-${label}-${size.name}.png`, fullPage: true });
      });
    }
  }
});
