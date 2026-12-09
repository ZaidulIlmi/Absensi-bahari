import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { mockMatchMedia } from './matchMedia';

beforeEach(() => {
  // Bawaan: perangkat memakai mode terang. Tes tertentu menggantinya.
  mockMatchMedia(false);
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  cleanup();
});
