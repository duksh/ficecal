import { describe, it, expect } from 'vitest';
import { workforceAdjustedRoi, naiveRoi, transitionCosts, breakEvenRealisation } from '../src';

/**
 * Golden test: reproduce DBA proposal F15, Table 2 (MUR million, 5 years).
 * Stated assumptions: 100 FTE at MUR 0.9m, platform 20 build + 8/yr, severance
 * 1× salary, reskilling 0.4m, upskilling 0.15m per head.
 * IMPLIED (not stated in the proposal text; derived so Table 2 reconciles):
 *   rework A = 19.0, rework B = 6.0, augmentation uplift B = 37.5.
 * See docs/model-spec.md §5.3.
 */
const salary = 0.9;
const platform = { platformBuild: 20, platformRunPerYear: 8, years: 5 };

describe('WA-ROI reproduces proposal Table 2', () => {
  it('naive FinOps view: cost 60, benefit 180, ROI 200%, 50% realised → 50%', () => {
    const r = naiveRoi(platform, 40 * salary * 5);
    expect(r.totalCost).toBeCloseTo(60, 10);
    expect(r.totalBenefit).toBeCloseTo(180, 10);
    expect(r.netValue).toBeCloseTo(120, 10);
    expect(r.roi).toBeCloseTo(2.0, 10);
    expect(naiveRoi(platform, 180, 0.5).roi).toBeCloseTo(0.5, 10);
  });

  it('Option A automate and exit: cost 115, ROI 57%, 50% realised → −22%', () => {
    const t = transitionCosts({ salary, exitFte: 40, severanceMultiple: 1, reskillFte: 0, reskillCostPerHead: 0.4, upskillFte: 0, upskillCostPerHead: 0.15 });
    const costs = { ...platform, ...t, rework: 19 };
    const a = workforceAdjustedRoi(costs, { automationLabourSavings: 180 });
    expect(a.totalCost).toBeCloseTo(115, 10);
    expect(a.netValue).toBeCloseTo(65, 10);
    expect(Math.round(a.roi * 100)).toBe(57);
    expect(Math.round(workforceAdjustedRoi(costs, { automationLabourSavings: 180 }, 0.5).roi * 100)).toBe(-22);
  });

  it('Option B augment and redeploy: cost 83.25, benefit 150, ROI 80%, 50% realised → 53%', () => {
    const t = transitionCosts({ salary, exitFte: 10, severanceMultiple: 1, reskillFte: 15, reskillCostPerHead: 0.4, upskillFte: 15, upskillCostPerHead: 0.15 });
    const costs = { ...platform, ...t, rework: 6 };
    const benefits = { automationLabourSavings: 10 * salary * 5, avoidedExternalHiring: 15 * salary * 5, augmentationUplift: 37.5 };
    const b = workforceAdjustedRoi(costs, benefits);
    expect(b.totalCost).toBeCloseTo(83.25, 10);
    expect(b.totalBenefit).toBeCloseTo(150, 10);
    expect(b.netValue).toBeCloseTo(66.75, 10);
    expect(Math.round(b.roi * 100)).toBe(80);
    expect(Math.round(workforceAdjustedRoi(costs, benefits, 0.5).roi * 100)).toBe(53);
  });
});

describe('break-even realisation', () => {
  it('naive: 60 ÷ 180 = 33%; Option A: 115 ÷ 180 = 64%; Option B breaks even with no automation savings', () => {
    expect(breakEvenRealisation(platform, { automationLabourSavings: 180 })).toBeCloseTo(1 / 3, 12);
    const tA = transitionCosts({ salary, exitFte: 40, severanceMultiple: 1, reskillFte: 0, reskillCostPerHead: 0.4, upskillFte: 0, upskillCostPerHead: 0.15 });
    expect(breakEvenRealisation({ ...platform, ...tA, rework: 19 }, { automationLabourSavings: 180 })).toBeCloseTo(115 / 180, 12);
    const tB = transitionCosts({ salary, exitFte: 10, severanceMultiple: 1, reskillFte: 15, reskillCostPerHead: 0.4, upskillFte: 15, upskillCostPerHead: 0.15 });
    const b = breakEvenRealisation({ ...platform, ...tB, rework: 6 }, { automationLabourSavings: 45, avoidedExternalHiring: 67.5, augmentationUplift: 37.5 });
    expect(b).toBe(0); // 67.5 + 37.5 = 105 > 83.25 cost
    expect(breakEvenRealisation(platform, { automationLabourSavings: 0 })).toBeNull();
  });
});
