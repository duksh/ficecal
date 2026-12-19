import { describe, it, expect } from 'vitest';
import { TABLE2_INPUTS, evaluateInvestment, roiCurve, InvestmentInputError } from '../src/lib/investment';

describe('Investment Case reproduces proposal Table 2', () => {
  const r = evaluateInvestment(TABLE2_INPUTS, 1);
  const pct = (x: number) => Math.round(x * 100);

  it('ROI: naive 200%, A 57%, B 80%', () => {
    expect(pct(r.naive.at.roi)).toBe(200);
    expect(pct(r.a.at.roi)).toBe(57);
    expect(pct(r.b.at.roi)).toBe(80);
  });

  it('at 50% realisation: naive 50%, A −22%, B 53%', () => {
    expect(pct(r.naive.atHalf.roi)).toBe(50);
    expect(pct(r.a.atHalf.roi)).toBe(-22);
    expect(pct(r.b.atHalf.roi)).toBe(53);
  });

  it('costs 60 / 115 / 83.25 and break-even 33% / 64% / none needed', () => {
    expect(r.naive.at.totalCost).toBeCloseTo(60, 9);
    expect(r.a.at.totalCost).toBeCloseTo(115, 9);
    expect(r.b.at.totalCost).toBeCloseTo(83.25, 9);
    expect(r.naive.breakEven).toBeCloseTo(1 / 3, 9);
    expect(r.a.breakEven).toBeCloseTo(115 / 180, 9);
    expect(r.b.breakEven).toBe(0);
  });

  it('the curve at 100% equals the headline ROI', () => {
    const c = roiCurve(r.a);
    expect(c).toHaveLength(21);
    expect(c[20]!.roi).toBeCloseTo(r.a.at.roi, 12);
  });

  it('rejects negative inputs with a readable message', () => {
    expect(() => evaluateInvestment({ ...TABLE2_INPUTS, a: { ...TABLE2_INPUTS.a, rework: -1 } }, 1)).toThrow(InvestmentInputError);
  });
});
