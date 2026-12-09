// F-03: login → beranda dengan backend FastAPI + MariaDB sungguhan (SB9-F-08 ≤ 2 detik).
// Jalankan: backend `uvicorn app.main:app --port 8000`, lalu
//   E2E_BACKEND=1 E2E_USERNAME=admin E2E_PASSWORD=... npx playwright test e2e/login-backend.spec.ts
// vite preview meneruskan /api ke VITE_DEV_BACKEND_URL (bawaan http://localhost:8000).
import { expect, test } from '@playwright/test';

test.skip(!process.env.E2E_BACKEND, 'jalankan dengan E2E_BACKEND=1 dan backend aktif');

test('login admin sungguhan → Dashboard ≤ 2 detik (rata-rata 10 kali)', async ({ page }) => {
  const durations: number[] = [];
  for (let i = 0; i < 10; i++) {
    await page.goto('/masuk');
    await page.getByLabel('Username atau NIP').fill(process.env.E2E_USERNAME ?? 'admin');
    await page.getByLabel('Kata sandi', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
    const start = Date.now();
    await page.getByRole('button', { name: 'Masuk' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    durations.push(Date.now() - start);
    await page.getByRole('button', { name: /Keluar/ }).click();
  }
  const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
  console.log(`login sungguhan: rata-rata ${avg.toFixed(0)} ms, maks ${Math.max(...durations)} ms`);
  expect(Math.max(...durations)).toBeLessThanOrEqual(2000);
});
