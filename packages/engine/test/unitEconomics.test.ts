import { describe, it, expect } from 'vitest';
import { breakEvenClients, costPerClient, totalCost, contributionMarginPerClient, minimumPrice, legacyV1TotalCost } from '../src';

const model = { fixedMonthly: 10_000, variablePerClient: 20 };

describe('core unit economics (spec §2)', () => {
  it('worked example: break-even = F / (ARPU − v) = 200 clients', () => {
    expect(breakEvenClients(70, model)).toBe(200);
    expect(70 * 200).toBeGreaterThanOrEqual(totalCost(200, model));
    expect(70 * 199).toBeLessThan(totalCost(199, model));
  });

  it('total cost never falls as clients are added (fixes M1)', () => {
    for (let n = 1; n < 1000; n += 37) expect(totalCost(n + 1, model)).toBeGreaterThan(totalCost(n, model));
  });

  it('cost per client falls with scale (amortisation of F)', () => {
    expect(costPerClient(100, model)).toBe(120);
    expect(costPerClient(1000, model)).toBe(30);
  });

  it('contribution margin and minimum price', () => {
    expect(contributionMarginPerClient(100, 70, model)).toBe(50);
    expect(minimumPrice(1000, model, 0.15)).toBeCloseTo(34.5, 10);
  });

  it('returns null when ARPU never covers variable cost', () => {
    expect(breakEvenClients(20, model)).toBeNull();
  });

  it('non-linear scaling uses a scan and agrees with brute force', () => {
    const m = { ...model, referenceClients: 100, scaleExponent: 0.9 };
    const be = breakEvenClients(70, m)!;
    expect(70 * be).toBeGreaterThanOrEqual(totalCost(be, m));
    expect(70 * (be - 1)).toBeLessThan(totalCost(be - 1, m));
  });

  it('documents v1 finding M1: v1 total cost FALLS when the dev term dominates', () => {
    const p = { K: 50_000, alpha: 0.5, c: 10, beta: 1.1 };
    expect(legacyV1TotalCost(10, p)).toBeLessThan(legacyV1TotalCost(1, p));
  });
});
