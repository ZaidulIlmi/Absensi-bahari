import { defineConfig, devices } from '@playwright/test';

// SB9-NF-15 (F-19): Chrome, Firefox, Safari (WebKit), HP Android (Pixel 5, Chromium) dan iPhone (WebKit).
// Spesifikasi yang butuh kamera tiruan berupa berkas video (--use-file-for-fake-video-capture) hanya
// bisa di Chromium; di Firefox/WebKit kamera dicek oleh e2e/camera.spec.ts (D-53).
const CHROMIUM_ONLY = [
  /checkin\.spec\.ts/,
  /face\.spec\.ts/,
  /offline\.spec\.ts/,
  /scan\.spec\.ts/,
  /screenshots.*\.spec\.ts/,
  /login-backend\.spec\.ts/,
];
// HP: layar-layar utama (aksesibilitas, tata letak), masuk, tema, keamanan, kamera.
const MOBILE = /(accessibility|camera|theme|security|smoke)\.spec\.ts/;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    // Pengguna sekolah memakai perangkat berbahasa Indonesia (format tanggal dd/mm/yyyy).
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: CHROMIUM_ONLY },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testIgnore: CHROMIUM_ONLY },
    { name: 'android', use: { ...devices['Pixel 5'] }, testMatch: MOBILE },
    { name: 'iphone', use: { ...devices['iPhone 12'] }, testMatch: MOBILE },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
