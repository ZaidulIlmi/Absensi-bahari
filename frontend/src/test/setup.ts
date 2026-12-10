import '@testing-library/jest-dom/vitest';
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

afterEach(() => {
  if (hasDom) cleanup();
});
