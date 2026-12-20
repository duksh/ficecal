/**
 * Cloud bill check for the executive front door.
 *
 * Three answers (monthly bill, commitment cover, share traced to owners) give
 * a commitment saving estimate. The maths is the engine's own
 * evaluateCommitment, run twice:
 *
 *   steady usage      U = bill × steady share            (steady share: Assumed 60%)
 *   today             evaluateCommitment(U, cover × U, d)
 *   at target cover   evaluateCommitment(U, 0.8 × U, d)
 *   saving            = savings(at target) − savings(today)
 *                     = U × max(0, 0.8 − cover) × d
 *
 * Example: bill Rs 2,000,000, cover 25%, d = 28%
 *   U = 1,200,000 → saving = 1,200,000 × 0.55 × 0.28 = Rs 184,800 a month (9.2%).
 *
 * Waste (idle resources) is NOT estimated here: it is "Not measured" until a
 * bill is loaded, so the page never invents it.
 */
import { evaluateCommitment } from '@ficecal/engine';

export type Evidence = 'input' | 'assumed' | 'cited' | 'bill' | 'notMeasured';

export interface Assumption {
  id: 'steady' | 'target' | 'discount' | 'discountHigh' | 'waste';
  value: number | null;
  evidence: Evidence;
  /** Where the number comes from (URL or short note). */
  source?: string;
}

export const STEADY_SHARE: Assumption = { id: 'steady', value: 0.6, evidence: 'assumed' };
export const TARGET_COVER: Assumption = { id: 'target', value: 0.8, evidence: 'assumed' };
/** Google Cloud Compute flexible committed use discount, 1-year term. */
export const DISCOUNT_1Y: Assumption = {
  id: 'discount',
  value: 0.28,
  evidence: 'cited',
  source: 'https://cloud.google.com/compute/docs/instances/committed-use-discounts-overview',
};
/** Same, 3-year term: the high end of the range. */
export const DISCOUNT_3Y: Assumption = {
  id: 'discountHigh',
  value: 0.46,
  evidence: 'cited',
  source: 'https://cloud.google.com/compute/docs/instances/committed-use-discounts-overview',
};
export const WASTE: Assumption = { id: 'waste', value: null, evidence: 'notMeasured' };

export interface CloudInputs {
  /** Monthly cloud bill in the chosen currency. */
  bill: number;
  /** Share of steady usage already under a commitment (0..1). */
  cover: number;
  /** Share of the bill traced to a named owner (0..1). */
  traced: number;
  /** Optional: number of customers, for cost per customer. */
  customers?: number;
  /** Present when the bill and cover were read from a FOCUS file. */
  measured?: MeasuredFacts;
}

/** What a loaded FOCUS bill adds (see billCheck.ts). */
export interface MeasuredFacts {
  months: number;
  /** Unused commitment paid for, per month. */
  unusedPerMonth: number;
  /** Share of commitments used, or null with no commitments. */
  utilisation: number | null;
  /** Cover was measured too (false when the file has no PricingCategory). */
  coverMeasured: boolean;
}

export type CloudVerdict = 'clear' | 'some' | 'wellRun';

export interface CloudResult {
  steadyUsage: number;
  saving: { value: number; high: number };
  savingShare: number;
  verdict: CloudVerdict;
  /** Cost per customer today and after the saving; null with no customers. */
  perCustomer: { now: number; after: number } | null;
  /** Owners: the share of the bill nobody is named for. */
  untraced: number;
  assumptions: Assumption[];
}

export class CloudInputError extends Error {
  constructor(public fields: (keyof CloudInputs)[]) {
    super(`Check: ${fields.join(', ')}`);
  }
}

function validate(i: CloudInputs) {
  const bad: (keyof CloudInputs)[] = [];
  if (!(i.bill > 0)) bad.push('bill');
  if (!(i.cover >= 0 && i.cover <= 1)) bad.push('cover');
  if (!(i.traced >= 0 && i.traced <= 1)) bad.push('traced');
  if (i.customers !== undefined && !(i.customers > 0)) bad.push('customers');
  if (i.measured && !(i.measured.months >= 1 && i.measured.unusedPerMonth >= 0)) bad.push('measured');
  if (bad.length) throw new CloudInputError(bad);
}

function commitmentGain(steady: number, cover: number, target: number, d: number): number {
  const today = evaluateCommitment({ onDemandUsage: steady, commitment: steady * cover, discountRate: d });
  const atTarget = evaluateCommitment({ onDemandUsage: steady, commitment: steady * Math.max(cover, target), discountRate: d });
  return atTarget.savings - today.savings;
}

export function verdictFor(share: number): CloudVerdict {
  if (share >= 0.08) return 'clear';
  if (share >= 0.02) return 'some';
  return 'wellRun';
}

export function evaluateCloud(i: CloudInputs, steadyShare = STEADY_SHARE.value!): CloudResult {
  validate(i);
  const steady = i.bill * steadyShare;
  const target = TARGET_COVER.value!;
  const value = commitmentGain(steady, i.cover, target, DISCOUNT_1Y.value!);
  const high = commitmentGain(steady, i.cover, target, DISCOUNT_3Y.value!);
  const savingShare = value / i.bill;
  return {
    steadyUsage: steady,
    saving: { value, high },
    savingShare,
    verdict: verdictFor(savingShare),
    perCustomer: i.customers ? { now: i.bill / i.customers, after: (i.bill - value) / i.customers } : null,
    untraced: 1 - i.traced,
    assumptions: [{ ...STEADY_SHARE, value: steadyShare }, TARGET_COVER, DISCOUNT_1Y, DISCOUNT_3Y, WASTE],
  };
}
