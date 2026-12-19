/**
 * Investment Case: naive FinOps ROI vs Workforce-Adjusted ROI (WA-ROI) for two
 * workforce strategies, per DBA proposal F15 §4.3.7, Tables 1–2.
 * All money is in one currency unit chosen by the user (Table 2 uses MUR million).
 */
import type { ValueClaimInput } from '@ficecal/engine';
import { EXAMPLE_CLAIMS } from './valueClaims';
import { breakEvenRealisation, naiveRoi, transitionCosts, workforceAdjustedRoi, type WtcvCosts, type WtcvBenefits, type WtcvResult } from '@ficecal/engine';

export interface OptionInputs {
  name: string;
  /** Roles whose work is automated and whose cost is avoided (FTE). */
  automatedFte: number;
  /** People who leave and receive severance (FTE). */
  exitFte: number;
  severanceMultiple: number;
  reskillFte: number;
  reskillCostPerHead: number;
  upskillFte: number;
  upskillCostPerHead: number;
  /** Redeployed people who fill roles you would otherwise hire for (FTE). */
  avoidedHireFte: number;
  /** Extra value from people working with AI, over the whole horizon. */
  augmentationUplift: number;
  /** Fixing AI errors and incidents, over the whole horizon. */
  rework: number;
}

export interface InvestmentInputs {
  currency: string;
  unitLabel: string;
  years: number;
  salaryPerFte: number;
  platformBuild: number;
  platformRunPerYear: number;
  a: OptionInputs;
  b: OptionInputs;
  /** Value claims (Observe → Net → Convert → Book), full currency units a year. Optional: older files have none. */
  valueClaims?: ValueClaimInput[];
}

/** Proposal F15 Table 2 (MUR million, 5 years). Rework and uplift are IMPLIED values (model-spec §5.3). */
export const TABLE2_INPUTS: InvestmentInputs = {
  currency: 'MUR',
  unitLabel: 'million',
  years: 5,
  salaryPerFte: 0.9,
  platformBuild: 20,
  platformRunPerYear: 8,
  a: {
    name: 'A: Automate and exit', automatedFte: 40, exitFte: 40, severanceMultiple: 1,
    reskillFte: 0, reskillCostPerHead: 0.4, upskillFte: 0, upskillCostPerHead: 0.15,
    avoidedHireFte: 0, augmentationUplift: 0, rework: 19,
  },
  b: {
    name: 'B: Augment and redeploy', automatedFte: 10, exitFte: 10, severanceMultiple: 1,
    reskillFte: 15, reskillCostPerHead: 0.4, upskillFte: 15, upskillCostPerHead: 0.15,
    avoidedHireFte: 15, augmentationUplift: 37.5, rework: 6,
  },
  valueClaims: EXAMPLE_CLAIMS,
};

export interface OptionResult {
  name: string;
  costs: WtcvCosts;
  benefits: WtcvBenefits;
  at: WtcvResult;
  atHalf: WtcvResult;
  breakEven: number | null;
}

export interface InvestmentResult {
  naive: OptionResult;
  a: OptionResult;
  b: OptionResult;
  realisation: number;
}

export class InvestmentInputError extends Error {}

function build(i: InvestmentInputs, o: OptionInputs) {
  const t = transitionCosts({
    salary: i.salaryPerFte, exitFte: o.exitFte, severanceMultiple: o.severanceMultiple,
    reskillFte: o.reskillFte, reskillCostPerHead: o.reskillCostPerHead,
    upskillFte: o.upskillFte, upskillCostPerHead: o.upskillCostPerHead,
  });
  const costs: WtcvCosts = { platformBuild: i.platformBuild, platformRunPerYear: i.platformRunPerYear, years: i.years, ...t, rework: o.rework };
  const benefits: WtcvBenefits = {
    automationLabourSavings: o.automatedFte * i.salaryPerFte * i.years,
    avoidedExternalHiring: o.avoidedHireFte * i.salaryPerFte * i.years,
    augmentationUplift: o.augmentationUplift,
  };
  return { costs, benefits };
}

function validate(i: InvestmentInputs) {
  const all: [string, number][] = [
    ['Years', i.years], ['Salary per FTE', i.salaryPerFte], ['Platform build', i.platformBuild], ['Platform run per year', i.platformRunPerYear],
  ];
  for (const o of [i.a, i.b])
    for (const [k, v] of Object.entries(o)) if (typeof v === 'number') all.push([`${o.name}: ${k}`, v]);
  for (const [k, v] of all) if (!Number.isFinite(v) || v < 0) throw new InvestmentInputError(`${k} must be a number of 0 or more.`);
  if (i.years <= 0) throw new InvestmentInputError('Years must be more than 0.');
  if (i.platformBuild + i.platformRunPerYear <= 0) throw new InvestmentInputError('Enter a platform cost above 0.');
}

export function evaluateInvestment(i: InvestmentInputs, realisation: number): InvestmentResult {
  validate(i);
  const one = (name: string, costs: WtcvCosts, benefits: WtcvBenefits): OptionResult => ({
    name, costs, benefits,
    at: workforceAdjustedRoi(costs, benefits, realisation),
    atHalf: workforceAdjustedRoi(costs, benefits, 0.5),
    breakEven: breakEvenRealisation(costs, benefits),
  });
  const A = build(i, i.a);
  const B = build(i, i.b);
  const platform = { platformBuild: i.platformBuild, platformRunPerYear: i.platformRunPerYear, years: i.years };
  // The naive FinOps view of Option A: platform cost against automation savings only.
  const naive: OptionResult = {
    name: 'Naive FinOps view', costs: platform, benefits: { automationLabourSavings: A.benefits.automationLabourSavings },
    at: naiveRoi(platform, A.benefits.automationLabourSavings, realisation),
    atHalf: naiveRoi(platform, A.benefits.automationLabourSavings, 0.5),
    breakEven: breakEvenRealisation(platform, { automationLabourSavings: A.benefits.automationLabourSavings }),
  };
  return { naive, a: one(i.a.name, A.costs, A.benefits), b: one(i.b.name, B.costs, B.benefits), realisation };
}

/** ROI at each realisation level, for the chart. */
export function roiCurve(o: OptionResult, steps = 20): { r: number; roi: number }[] {
  return Array.from({ length: steps + 1 }, (_, k) => {
    const r = k / steps;
    return { r, roi: workforceAdjustedRoi(o.costs, o.benefits, r).roi };
  });
}
