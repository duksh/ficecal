import { describe, it, expect } from 'vitest';
import { tornado, monteCarlo, seededRandom, triangular, percentile, type UncertainParam } from '../src';

type I = { a: number; b: number };
const params: UncertainParam<I>[] = [
  { id: 'a', label: 'a', low: 0, base: 1, high: 2, apply: (i, v) => ({ ...i, a: v }) },
  { id: 'b', label: 'b', low: 9, base: 10, high: 11, apply: (i, v) => ({ ...i, b: v }) },
];
const metric = (i: I) => 10 * i.a + i.b; // a matters 10× more per unit, and has a wider range

describe('tornado', () => {
  it('ranks parameters by how much they move the result', () => {
    const t = tornado({ a: 1, b: 10 }, params, metric);
    expect(t.base).toBe(20);
    expect(t.bars.map((b) => b.id)).toEqual(['a', 'b']);
    expect(t.bars[0]).toMatchObject({ atLow: 10, atHigh: 30, swing: 20 });
    expect(t.bars[1]).toMatchObject({ atLow: 19, atHigh: 21, swing: 2 });
  });
});

describe('Monte Carlo', () => {
  it('is reproducible with the same seed and differs with another', () => {
    const a = monteCarlo({ a: 1, b: 10 }, params, metric, { runs: 500, seed: 1 });
    const b = monteCarlo({ a: 1, b: 10 }, params, metric, { runs: 500, seed: 1 });
    const c = monteCarlo({ a: 1, b: 10 }, params, metric, { runs: 500, seed: 2 });
    expect(a.samples).toEqual(b.samples);
    expect(a.samples).not.toEqual(c.samples);
  });

  it('symmetric triangular inputs give a median near the base and P10 < P50 < P90', () => {
    const r = monteCarlo({ a: 1, b: 10 }, params, metric, { runs: 4000, threshold: 20 });
    expect(r.p50).toBeCloseTo(20, 0);
    expect(r.p10).toBeLessThan(r.p50);
    expect(r.p90).toBeGreaterThan(r.p50);
    expect(r.probAbove).toBeGreaterThan(0.45);
    expect(r.probAbove).toBeLessThan(0.55);
  });

  it('triangular sampler stays in range and hits the mode at the right quantile', () => {
    expect(triangular(0, 1, 2, 5)).toBe(1);
    expect(triangular(1, 1, 2, 5)).toBe(5);
    expect(triangular(0.25, 1, 2, 5)).toBeCloseTo(2, 12); // P(X<mode) = (2-1)/(5-1)
    const u = seededRandom(7);
    for (let k = 0; k < 1000; k++) {
      const x = u();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([0, 10], 0.1)).toBeCloseTo(1, 12);
  });
});
