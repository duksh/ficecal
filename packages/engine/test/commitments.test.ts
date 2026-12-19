import { describe, it, expect } from 'vitest';
import { evaluateCommitment, amortiseUpfront } from '../src';

describe('commitment discounts (spec §3, fixes M3)', () => {
  it('worked example: U=1000, C=800, d=30% → cost 760, coverage 80%', () => {
    const r = evaluateCommitment({ onDemandUsage: 1000, commitment: 800, discountRate: 0.3 });
    expect(r.effectiveCost).toBeCloseTo(760, 10);
    expect(r.savings).toBeCloseTo(240, 10);
    expect(r.coverage).toBeCloseTo(0.8, 10);
    expect(r.utilisation).toBe(1);
    expect(r.breakEvenUtilisation).toBeCloseTo(0.7, 10);
  });

  it('over-commitment loses money below break-even utilisation', () => {
    const r = evaluateCommitment({ onDemandUsage: 500, commitment: 800, discountRate: 0.3 });
    expect(r.effectiveCost).toBeCloseTo(560, 10);
    expect(r.savings).toBeCloseTo(-60, 10);
    expect(r.wastedCommitment).toBeCloseTo(210, 10);
  });

  it('exactly at break-even utilisation, savings are zero', () => {
    const r = evaluateCommitment({ onDemandUsage: 560, commitment: 800, discountRate: 0.3 });
    expect(r.savings).toBeCloseTo(0, 10);
  });

  it('BilledCost vs EffectiveCost for an upfront purchase', () => {
    const { billed, effective } = amortiseUpfront(1200, 12);
    expect(billed[0]).toBe(1200);
    expect(billed.slice(1).every((x) => x === 0)).toBe(true);
    expect(effective.every((x) => x === 100)).toBe(true);
    expect(billed.reduce((a, b) => a + b)).toBe(effective.reduce((a, b) => a + b));
  });
});
