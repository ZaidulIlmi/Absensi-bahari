// F-16: alamat API-45/46 dan teks peringkat (SB9-F-10 sementara, D-50).
import { describe, expect, it } from 'vitest';
import { ME_GITA, ME_NOT_RANKED } from '../test/earlyFixtures';
import { earlyExportPath, earlyPath, earlySummary, myPositionText } from './earlyArrivals';

describe('earlyArrivals', () => {
  it('alamat hanya memuat isian yang diisi, urutan tetap', () => {
    expect(earlyPath({ type: 'teacher', limit: 5 })).toBe('/reports/early-arrivals?type=teacher&limit=5');
    expect(earlyPath({ type: 'student', period: 'semester', month: '2026-11', classroomId: '7', limit: 100 })).toBe(
      '/reports/early-arrivals?type=student&period=semester&month=2026-11&classroom_id=7&limit=100',
    );
    expect(earlyExportPath('pdf', { type: 'student', period: 'week', classroomId: '7' })).toBe(
      '/reports/early-arrivals/export?type=student&format=pdf&period=week&classroom_id=7',
    );
  });

  it('ringkasan satu baris: hari datang awal, persen, rata-rata jam', () => {
    expect(earlySummary(ME_GITA)).toBe('2/2 hari datang awal (100,0%) · rata-rata 06.40');
  });

  it('posisi guru sendiri: peringkat atau belum masuk peringkat', () => {
    expect(myPositionText(ME_GITA, 5)).toBe('Peringkat 2 dari 5 guru');
    expect(myPositionText(ME_GITA, 3, 'karyawan')).toBe('Peringkat 2 dari 3 karyawan');
    expect(myPositionText(ME_NOT_RANKED, 5)).toBe('Belum masuk peringkat: belum pernah datang paling lambat batas terlambat');
    expect(myPositionText({ ...ME_NOT_RANKED, present_days: 0, average_arrival: null }, 5)).toBe('Belum ada absen masuk pada periode ini');
  });
});
