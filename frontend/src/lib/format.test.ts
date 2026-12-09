// F-04: format waktu Indonesia di zona waktu sekolah (D-20: server menyimpan UTC).
import { describe, expect, it } from 'vitest';
import { formatDateTime, timeZoneLabel } from './format';

describe('formatDateTime', () => {
  it('UTC → WIB', () => {
    expect(formatDateTime('2026-01-05T02:03:04Z', 'Asia/Jakarta')).toBe('05/01/2026 09.03.04 WIB');
  });

  it('melewati tengah malam berganti tanggal', () => {
    expect(formatDateTime('2025-06-01T23:30:00Z', 'Asia/Jakarta')).toBe('02/06/2025 06.30.00 WIB');
  });

  it('WITA dan WIT', () => {
    expect(formatDateTime('2025-07-01T16:30:00Z', 'Asia/Makassar')).toBe('02/07/2025 00.30.00 WITA');
    expect(formatDateTime('2025-07-01T16:30:00Z', 'Asia/Jayapura')).toBe('02/07/2025 01.30.00 WIT');
  });

  it('teks bukan tanggal dikembalikan apa adanya', () => {
    expect(formatDateTime('bukan-tanggal', 'Asia/Jakarta')).toBe('bukan-tanggal');
  });
});

describe('timeZoneLabel', () => {
  it('zona Indonesia diberi singkatan, lainnya nama aslinya', () => {
    expect(timeZoneLabel('Asia/Jakarta')).toBe('WIB');
    expect(timeZoneLabel('Asia/Pontianak')).toBe('WIB');
    expect(timeZoneLabel('Asia/Makassar')).toBe('WITA');
    expect(timeZoneLabel('Asia/Jayapura')).toBe('WIT');
    expect(timeZoneLabel('Europe/London')).toBe('Europe/London');
  });
});
