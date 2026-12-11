// F-14: format angka laporan (persen gaya Indonesia) dan alamat API.
import { describe, expect, it } from 'vitest';
import { monthLabel, percentText, studentExportPath, studentReportPath, teacherExportPath, teacherReportPath } from './reports';

describe('laporan', () => {
  it('persen satu desimal dengan koma; kosong = "-"', () => {
    expect(percentText(75)).toBe('75,0%');
    expect(percentText(42.857)).toBe('42,9%');
    expect(percentText(null)).toBe('-');
  });

  it('nama bulan Indonesia', () => {
    expect(monthLabel('2026-12')).toBe('Desember 2026');
    expect(monthLabel('2027-01')).toBe('Januari 2027');
  });

  it('alamat laporan guru dan siswa hanya memuat isian yang terisi', () => {
    expect(teacherReportPath({})).toBe('/reports/teachers');
    expect(teacherReportPath({ dateFrom: '2026-12-01', dateTo: '2026-12-05', teacherId: '1' })).toBe(
      '/reports/teachers?date_from=2026-12-01&date_to=2026-12-05&teacher_id=1',
    );
    expect(teacherExportPath('xlsx', { dateFrom: '2026-12-01', dateTo: '2026-12-05' })).toBe(
      '/reports/teachers/export?format=xlsx&date_from=2026-12-01&date_to=2026-12-05',
    );
    expect(studentReportPath('4', '')).toBe('/reports/students?classroom_id=4');
    expect(studentReportPath('4', '2026-11')).toBe('/reports/students?classroom_id=4&month=2026-11');
    expect(studentExportPath('pdf', '2026-12', '4')).toBe('/reports/students/export?format=pdf&month=2026-12&classroom_id=4');
  });
});
