// D-55: ombak laut di halaman Masuk: tidak beraturan dan bergerak pelan (tanpa tombol jeda, keputusan pengguna).
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SEA_LAYERS, seaPath, SeaWave } from './Wave';

describe('bentuk ombak', () => {
  it('tiga lapis dengan jarak dan tinggi ombak yang tidak sama (tidak beraturan)', () => {
    expect(SEA_LAYERS).toHaveLength(3);
    for (const layer of SEA_LAYERS) {
      const gaps = layer.points.slice(1).map(([t], i) => t - layer.points[i][0]);
      expect(new Set(gaps.map((g) => Math.round(g))).size).toBeGreaterThan(3);
      const offsets = layer.points.map(([, x]) => Math.round(x));
      expect(new Set(offsets).size).toBeGreaterThan(4);
    }
  });

  it('ombak menyambung tanpa patahan saat berulang (titik awal = titik akhir satu periode)', () => {
    for (const layer of SEA_LAYERS) {
      const d = seaPath(layer, true);
      const start = d.match(/^M0 0L([\d.]+) 0/);
      const end = d.match(/ ([\d.]+) 2400L0 2400Z$/);
      expect(start?.[1]).toBeDefined();
      expect(end?.[1]).toBe(start?.[1]);
    }
  });
});

describe('gerak ombak', () => {
  it('tanpa tombol jeda; ombak hanya hiasan dan disembunyikan dari pembaca layar', () => {
    const { container } = render(<SeaWave vertical />);
    expect(container.querySelector('[data-sea]')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('.sea-flow')).toHaveLength(3);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
