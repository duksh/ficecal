/**
 * Workforce Transition Cost and Value (WTCV) — DBA proposal F15, §4.3.7,
 * Tables 1 and 2.
 *
 *   WA-ROI = (realised labour savings + avoided external hiring
 *             + augmentation uplift − total cost) ÷ total cost
 *   total cost = platform TCO + severance + reskilling + upskilling + rework
 *
 * The "naive FinOps view" counts only platform cost and automation savings.
 * The realisation factor (Benefit Realisation Factor, Table 1) scales ONLY
 * the automation labour savings, because avoided hiring and augmentation
 * do not depend on automation performing as planned (Table 2 note).
 */

export interface WtcvCosts {
  platformBuild: number;
  platformRunPerYear: number;
  years: number;
  severance?: number;
  reskilling?: number;
  upskilling?: number;
  /** Rework and incident cost, incl. frontier-error cost. */
  rework?: number;
}

export interface WtcvBenefits {
  /** Labour cost avoided through automation, over the horizon, at 100% realisation. */
  automationLabourSavings: number;
  avoidedExternalHiring?: number;
  augmentationUplift?: number;
}

export interface WtcvResult {
  totalCost: number;
  totalBenefit: number;
  netValue: number;
  roi: number;
  breakdown: { platform: number; transition: number; rework: number };
}

export function workforceAdjustedRoi(costs: WtcvCosts, benefits: WtcvBenefits, realisationFactor = 1): WtcvResult {
  if (realisationFactor < 0 || realisationFactor > 1.5) throw new RangeError('realisationFactor must be in [0, 1.5]');
  if (costs.years <= 0) throw new RangeError('years must be > 0');
  const platform = costs.platformBuild + costs.platformRunPerYear * costs.years;
  const transition = (costs.severance ?? 0) + (costs.reskilling ?? 0) + (costs.upskilling ?? 0);
  const rework = costs.rework ?? 0;
  const totalCost = platform + transition + rework;
  const totalBenefit =
    benefits.automationLabourSavings * realisationFactor +
    (benefits.avoidedExternalHiring ?? 0) +
    (benefits.augmentationUplift ?? 0);
  const netValue = totalBenefit - totalCost;
  if (totalCost <= 0) throw new RangeError('total cost must be > 0');
  return { totalCost, totalBenefit, netValue, roi: netValue / totalCost, breakdown: { platform, transition, rework } };
}

/** Naive FinOps ROI: platform cost vs automation savings only. */
export function naiveRoi(costs: Pick<WtcvCosts, 'platformBuild' | 'platformRunPerYear' | 'years'>, automationLabourSavings: number, realisationFactor = 1): WtcvResult {
  return workforceAdjustedRoi({ ...costs }, { automationLabourSavings }, realisationFactor);
}

/** Helpers to build transition costs from headcounts (Table 2 assumptions). */
export function transitionCosts(p: {
  salary: number;
  exitFte: number;
  severanceMultiple: number;
  reskillFte: number;
  reskillCostPerHead: number;
  upskillFte: number;
  upskillCostPerHead: number;
}): { severance: number; reskilling: number; upskilling: number } {
  return {
    severance: p.exitFte * p.salary * p.severanceMultiple,
    reskilling: p.reskillFte * p.reskillCostPerHead,
    upskilling: p.upskillFte * p.upskillCostPerHead,
  };
}

/** Table 1 ratio metrics. */
export const augmentationRatio = (humanPlusAiTasks: number, aiOnlyTasks: number): number | null =>
  aiOnlyTasks > 0 ? humanPlusAiTasks / aiOnlyTasks : null;
export const benefitRealisationFactor = (realisedHours: number, plannedHours: number): number | null =>
  plannedHours > 0 ? realisedHours / plannedHours : null;
export const redeploymentRate = (redeployedFte: number, affectedFte: number): number | null =>
  affectedFte > 0 ? redeployedFte / affectedFte : null;
export const reskillingPerAutomatedRole = (reskillSpend: number, automatedFteEquivalent: number): number | null =>
  automatedFteEquivalent > 0 ? reskillSpend / automatedFteEquivalent : null;

/**
 * The share of planned automation savings that must arrive for ROI to reach 0.
 * Returns null when the case does not depend on automation savings (none planned),
 * 0 when it breaks even without them, and a value above 1 when even full
 * realisation does not pay back.
 */
export function breakEvenRealisation(costs: WtcvCosts, benefits: WtcvBenefits): number | null {
  if (benefits.automationLabourSavings <= 0) return null;
  const { totalCost } = workforceAdjustedRoi(costs, { ...benefits, automationLabourSavings: 0 }, 1);
  const other = (benefits.avoidedExternalHiring ?? 0) + (benefits.augmentationUplift ?? 0);
  return Math.max(0, (totalCost - other) / benefits.automationLabourSavings);
}
