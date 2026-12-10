// F-10 (SB9-F-01): jarak haversine di perangkat, sama dengan backend app/services/geo.py.
import { describe, expect, it } from 'vitest';
import { distanceM } from './geo';

const SCHOOL = [-7.218542, 112.783415] as const;

describe('distanceM', () => {
  it('nol untuk titik yang sama', () => {
    expect(distanceM(SCHOOL[0], SCHOOL[1], SCHOOL[0], SCHOOL[1])).toBeCloseTo(0, 6);
  });

  it('±30 m dan ±250 m ke utara', () => {
    expect(distanceM(SCHOOL[0], SCHOOL[1], SCHOOL[0] + 30 / 111_320, SCHOOL[1])).toBeCloseTo(30, 0);
    expect(distanceM(SCHOOL[0], SCHOOL[1], SCHOOL[0] + 250 / 111_320, SCHOOL[1])).toBeCloseTo(250, 0);
  });

  it('Monas → Bundaran HI ±2,2 km (sama dengan tes backend)', () => {
    const d = distanceM(-6.175392, 106.827153, -6.194979, 106.823032);
    expect(Math.abs(d - 2225) / 2225).toBeLessThan(0.02);
  });
});
