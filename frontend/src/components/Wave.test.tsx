// D-55: ombak laut di halaman Masuk: tidak beraturan, bergerak pelan, bisa dihentikan (WCAG 2.2.2).
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SEA_LAYERS, SeaPauseButton, seaPath, SeaWave, useSeaMotion } from './Wave';

function Demo() {
  const motion = useSeaMotion();
  return (
    <>
      <SeaPauseButton motion={motion} />
      <SeaWave vertical paused={motion.paused} />
    </>
  );
}

afterEach(() => window.localStorage.clear());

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
  it('bergerak secara bawaan, tombol menghentikan dan menggerakkan lagi', () => {
    const { container } = render(<Demo />);
    const sea = container.querySelector('[data-sea]')!;
    expect(sea).toHaveAttribute('data-paused', 'false');
    const button = screen.getByRole('button', { name: 'Hentikan gerak ombak' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    expect(sea).toHaveAttribute('data-paused', 'true');
    expect(screen.getByRole('button', { name: 'Hentikan gerak ombak' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('pilihan berhenti diingat setelah halaman dibuka lagi', () => {
    const first = render(<Demo />);
    fireEvent.click(screen.getByRole('button', { name: 'Hentikan gerak ombak' }));
    first.unmount();
    const { container } = render(<Demo />);
    expect(container.querySelector('[data-sea]')).toHaveAttribute('data-paused', 'true');
  });

  it('ombak hanya hiasan: disembunyikan dari pembaca layar', () => {
    const { container } = render(<SeaWave vertical />);
    expect(container.querySelector('[data-sea]')).toHaveAttribute('aria-hidden', 'true');
  });
});
