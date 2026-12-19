/**
 * Commitment discounts (fixes v1 finding M3).
 *
 * v1 modelled CUDs as g·c·n^(β·0.96), an exponent tweak. Real commitments
 * (GCP CUDs, AWS Savings Plans/RIs, Azure reservations, AI provisioned
 * throughput) work like a gym membership: you pay for the committed amount
 * whether you use it or not, at a discounted rate.
 *
 * Example: eligible on-demand usage U = $1,000/month, commitment C = $800
 * (on-demand equivalent), discount d = 30%.
 *   Paid for commitment = 800 × 0.70 = $560   (paid even if unused)
 *   Overflow on-demand  = 1,000 − 800 = $200
 *   Effective cost      = $760 → savings $240 (24%)
 *   Coverage = 80%, utilisation = 100%.
 * If usage drops to $500: cost = $560, savings = −$60 (you over-committed).
 * Break-even utilisation = 1 − d = 70%.
 *
 * FOCUS 1.5 mapping: covered rows carry PricingCategory = "Committed" and
 * CommitmentDiscountId; the Contract Commitment dataset describes the commitment.
 */

export interface CommitmentInput {
  /** Eligible usage at on-demand (list or contracted) rates, per month. */
  onDemandUsage: number;
  /** Committed amount expressed at on-demand-equivalent value, per month. */
  commitment: number;
  /** Discount rate as a fraction, e.g. 0.3 for 30%. */
  discountRate: number;
}

export interface CommitmentResult {
  effectiveCost: number;
  onDemandCost: number;
  savings: number;
  savingsRate: number;
  /** Share of usage covered by the commitment. */
  coverage: number;
  /** Share of the commitment actually used. */
  utilisation: number;
  /** Unused commitment value paid for (at discounted rate). */
  wastedCommitment: number;
  breakEvenUtilisation: number;
}

export function evaluateCommitment(input: CommitmentInput): CommitmentResult {
  const { onDemandUsage: U, commitment: C, discountRate: d } = input;
  if (U < 0 || C < 0) throw new RangeError('usage and commitment must be ≥ 0');
  if (d < 0 || d >= 1) throw new RangeError('discountRate must be in [0, 1)');
  const covered = Math.min(U, C);
  const committedPayment = C * (1 - d);
  const overflow = Math.max(0, U - C);
  const effectiveCost = committedPayment + overflow;
  const savings = U - effectiveCost;
  return {
    effectiveCost,
    onDemandCost: U,
    savings,
    savingsRate: U > 0 ? savings / U : 0,
    coverage: U > 0 ? covered / U : 0,
    utilisation: C > 0 ? covered / C : 0,
    wastedCommitment: Math.max(0, C - U) * (1 - d),
    breakEvenUtilisation: 1 - d,
  };
}

/**
 * Billed vs Effective cost of an upfront purchase (FOCUS cost metrics).
 * BilledCost lands in the month you pay; EffectiveCost spreads it over the term.
 */
export function amortiseUpfront(upfront: number, termMonths: number): { billed: number[]; effective: number[] } {
  if (termMonths <= 0 || !Number.isInteger(termMonths)) throw new RangeError('termMonths must be a positive integer');
  const billed = Array.from({ length: termMonths }, (_, i) => (i === 0 ? upfront : 0));
  const effective = Array.from({ length: termMonths }, () => upfront / termMonths);
  return { billed, effective };
}
