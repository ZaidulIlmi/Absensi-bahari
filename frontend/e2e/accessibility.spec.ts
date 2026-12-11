// F-19: aksesibilitas dan tampilan semua layar, mode terang dan gelap, di setiap proyek Playwright
// (Chromium, Firefox, WebKit/Safari, Pixel 5 Android, iPhone 12 iOS).
// - SB9-NF-14: WCAG 2.1 AA lewat axe-core (termasuk kontras ≥ 4,5:1).
// - SDBM-UI-01: huruf ≥ 16 px, target sentuh ≥ 48×48 px, jarak antar target ≥ 8 px.
// - SDBM-UI-05: tanpa gulir samping di 360/768/1366 px, tabel ≤ 25 baris per halaman.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { NEAR, SCREENS, type Screen } from './screens';
import { expect, test } from './test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const MIN_TARGET = 48;
const MIN_GAP = 8;
const MIN_FONT = 16;
const MAX_ROWS = 25;
const WIDTHS = [360, 768, 1366];

async function open(page: Page, screen: Screen) {
  if (screen.geolocation) {
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation(NEAR);
  }
  await screen.setup(page);
  await page.goto(screen.path);
  await screen.ready(page);
}

/** Target sentuh yang terlihat: tombol, tautan di luar kalimat, isian, tab. */
async function touchTargets(page: Page) {
  return page.evaluate(() => {
    const selector = 'button, a[href], input:not([type=hidden]), select, textarea, [role=tab], [role=button], summary';
    const out: { label: string; x: number; y: number; width: number; height: number }[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      // Tautan di dalam kalimat dikecualikan WCAG 2.5.5 (target "inline").
      if (el.tagName === 'A' && el.closest('p, li > span, td') && !el.className.includes('min-h')) continue;
      // Isian tersembunyi yang diwakili label (mis. pilih berkas, kotak centang bergaya) → ukur labelnya.
      let box = el.getBoundingClientRect();
      const label = el.closest('label') ?? (el.id ? document.querySelector<HTMLElement>(`label[for="${el.id}"]`) : null);
      if ((el.tagName === 'INPUT' && ['checkbox', 'radio', 'file'].includes((el as HTMLInputElement).type)) && label) {
        box = label.getBoundingClientRect();
      }
      const style = getComputedStyle(el);
      if (box.width <= 2 || box.height <= 2 || style.visibility === 'hidden' || style.display === 'none') continue;
      const name = (el.getAttribute('aria-label') ?? el.textContent ?? el.getAttribute('name') ?? el.tagName).trim().slice(0, 40);
      out.push({ label: `${el.tagName.toLowerCase()} "${name}"`, x: box.x, y: box.y, width: box.width, height: box.height });
    }
    return out;
  });
}

/** Elemen yang punya teks langsung dan ukuran hurufnya < 16 px. */
async function smallText(page: Page) {
  return page.evaluate((min) => {
    const bad: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!el || seen.has(el) || !node.textContent?.trim()) continue;
      seen.add(el);
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue; // sr-only
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < min) bad.push(`${el.tagName.toLowerCase()} ${size}px "${node.textContent.trim().slice(0, 30)}"`);
    }
    return bad;
  }, MIN_FONT);
}

for (const screen of SCREENS) {
  test.describe(screen.name, () => {
    for (const scheme of ['light', 'dark'] as const) {
      test(`WCAG 2.1 AA mode ${scheme === 'light' ? 'terang' : 'gelap'}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await open(page, screen);
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        const result = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
        const problems = result.violations.map(
          (v) => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.slice(0, 5).map((n) => n.target.join(' ')).join('\n    ')}`,
        );
        expect(problems, problems.join('\n')).toEqual([]);
      });
    }

    test('huruf ≥ 16 px, target sentuh ≥ 48×48 px berjarak ≥ 8 px', async ({ page }) => {
      await open(page, screen);
      expect(await smallText(page)).toEqual([]);
      const targets = await touchTargets(page);
      const small = targets
        .filter((t) => t.width < MIN_TARGET - 0.5 || t.height < MIN_TARGET - 0.5)
        .map((t) => `${t.label} ${Math.round(t.width)}×${Math.round(t.height)}`);
      expect(small).toEqual([]);
      const tight: string[] = [];
      for (let i = 0; i < targets.length; i++) {
        for (let j = i + 1; j < targets.length; j++) {
          const a = targets[i];
          const b = targets[j];
          const dx = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
          const dy = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
          const inside =
            (a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height) ||
            (b.x <= a.x && b.y <= a.y && b.x + b.width >= a.x + a.width && b.y + b.height >= a.y + a.height);
          if (inside) continue; // mis. kotak centang di dalam labelnya sendiri
          if (Math.max(dx, dy) < MIN_GAP - 0.5) tight.push(`${a.label} ↔ ${b.label} (${Math.round(Math.max(dx, dy))} px)`);
        }
      }
      expect(tight).toEqual([]);
    });

    test('tanpa gulir samping, tabel ≤ 25 baris per halaman', async ({ page, isMobile }) => {
      await open(page, screen);
      for (const width of isMobile ? [page.viewportSize()!.width] : WIDTHS) {
        if (!isMobile) await page.setViewportSize({ width, height: 900 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `lebar ${width} px`).toBeLessThanOrEqual(0);
      }
      const rows = await page.locator('table').evaluateAll((tables) => tables.map((t) => t.querySelectorAll('tbody tr').length));
      for (const count of rows) expect(count).toBeLessThanOrEqual(MAX_ROWS);
    });
  });
}
