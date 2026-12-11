// F-17 (SB9-NF-08, C300 3.6): semua tes e2e memakai `test` dari sini.
// Fixture otomatis mencatat pelanggaran Content-Security-Policy di halaman. Bila ada, tes gagal,
// supaya fitur baru yang butuh skrip sebaris, eval, atau sumber luar langsung ketahuan.
import { expect, test as base } from '@playwright/test';

export type CspViolation = { directive: string; blocked: string; source: string };

declare global {
  interface Window {
    __cspViolations?: CspViolation[];
  }
}

export const test = base.extend<{ cspViolations: CspViolation[]; failOnCspViolation: void }>({
  cspViolations: async ({ page }, use) => {
    const violations: CspViolation[] = [];
    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        window.__cspViolations?.push({
          directive: event.effectiveDirective,
          blocked: event.blockedURI,
          source: `${event.sourceFile}:${event.lineNumber}`,
        });
      });
    });
    page.on('console', (message) => {
      if (/Content Security Policy/i.test(message.text())) {
        violations.push({ directive: 'console', blocked: message.text(), source: page.url() });
      }
    });
    await use(violations);
  },
  failOnCspViolation: [
    async ({ page, cspViolations }, use) => {
      await use();
      if (!page.isClosed()) {
        const inPage = await page.evaluate(() => window.__cspViolations ?? []).catch(() => []);
        cspViolations.push(...inPage);
      }
      expect(cspViolations, 'pelanggaran CSP di halaman').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
