import '@testing-library/jest-dom/vitest';
// F-11: IndexedDB tiruan untuk komponen yang memakai penyimpanan absen offline (Dexie).
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { mockMatchMedia } from './matchMedia';

// Tes berlingkungan Node (mis. src/ml/parity.test.ts, F-08) tidak punya window/document.
const hasDom = typeof window !== 'undefined';

beforeEach(() => {
  if (!hasDom) return;
  // Bawaan: perangkat memakai mode terang. Tes tertentu menggantinya.
  mockMatchMedia(false);
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

afterEach(async () => {
  if (hasDom) cleanup();
  // F-11: data offline tidak terbawa ke tes berikutnya.
  const { clearOfflineData } = await import('../offline/db');
  await clearOfflineData().catch(() => undefined);
});
