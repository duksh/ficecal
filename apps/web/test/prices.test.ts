import { describe, it, expect } from 'vitest';
import { PRICES, ageInDays, isStale, compareModels, priceKey } from '../src/lib/prices';
import { EXAMPLE_INPUTS } from '../src/lib/useCase';

describe('model price catalogue', () => {
  it('every entry is dated, sourced from an https URL and has non-negative prices', () => {
    expect(PRICES.length).toBeGreaterThan(0);
    for (const p of PRICES) {
      expect(p.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(p.source).toMatch(/^https:\/\//);
      for (const v of [p.inputPerM, p.cacheReadPerM, p.outputPerM]) expect(v).toBeGreaterThanOrEqual(0);
      expect(p.cacheReadPerM).toBeLessThanOrEqual(p.inputPerM);
    }
    expect(new Set(PRICES.map(priceKey)).size).toBe(PRICES.length);
  });

  it('age and the 60-day staleness rule', () => {
    const p = { ...PRICES[0]!, asOf: '2026-10-01' };
    expect(ageInDays('2026-10-01', new Date('2026-11-30T12:00:00Z'))).toBe(60);
    expect(isStale(p, new Date('2026-11-30T12:00:00Z'))).toBe(false);
    expect(isStale(p, new Date('2026-12-01T00:00:00Z'))).toBe(true);
  });

  it('compares token cost per task across models, cheapest first, in local currency', () => {
    const rows = compareModels(EXAMPLE_INPUTS);
    expect(rows).toHaveLength(PRICES.length);
    const costs = rows.map((r) => r.perTask);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
    const sonnet = rows.find((r) => r.entry.modelId === 'claude-sonnet-5-5')!;
    // 6 calls × (1200×2 + 1800×0.10 + (400+800)×10) / 1e6 USD × 46 MUR
    expect(sonnet.perTask).toBeCloseTo(6 * ((1200 * 2 + 1800 * 0.1 + 1200 * 10) / 1e6) * 46, 9);
    expect(sonnet.perMonth).toBeCloseTo(sonnet.perTask * 20_000, 6);
  });
});
