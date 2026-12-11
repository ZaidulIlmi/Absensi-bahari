// F-15: backend tiruan untuk S05 Dashboard (API-44). Angka sama dengan src/test/dashboardFixtures.ts.
import type { Page } from '@playwright/test';
import { dashboardSummary } from '../src/test/dashboardFixtures';
import { mockEarlyApi } from './earlyHelpers';

export const admin = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
export const kepsek = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };

/** Pasang sesi, API-44, dan API-45 (kartu paling awal, F-16); kembalikan URL ringkasan yang diminta. */
export async function mockDashboardApi(page: Page, user: object = kepsek, options: { today?: boolean } = { today: true }) {
  const requests: string[] = [];
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, user);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
  await mockEarlyApi(page);
  await page.route('**/api/dashboard/summary**', (route) => {
    const url = new URL(route.request().url());
    requests.push(url.pathname + url.search);
    const date = url.searchParams.get('date');
    if (date === '2026-12-05') return route.fulfill({ json: dashboardSummary({ empty: true }) });
    if (date) return route.fulfill({ json: { ...dashboardSummary(), date } });
    return route.fulfill({ json: dashboardSummary({ today: options.today }) });
  });
  return { requests };
}
