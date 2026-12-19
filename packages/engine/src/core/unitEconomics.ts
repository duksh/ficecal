/**
 * Core unit economics (fixes v1 findings M1, M2, M4).
 *
 * v1 used TC(n) = K·n^-α + c·n^β, which makes the TOTAL development cost
 * fall as clients are added (finding M1). Amortisation should lower cost
 * PER CLIENT, not the total bill. v2 uses the textbook structure:
 *
 *   TC(n) = F + V(n)
 *   V(n)  = v · nRef · (n / nRef)^β      (β = 1 by default → linear)
 *   cost per client = TC(n) / n = F/n + V(n)/n
 *
 * Simple example: F = €10,000/month of fixed cost (team, base platform),
 * v = €20 per client per month, ARPU = €70.
 *   Break-even = F / (ARPU − v) = 10,000 / 50 = 200 clients.
 */

export interface CostModel {
  /** Fixed monthly cost F (does not change with clients). */
  fixedMonthly: number;
  /** Variable cost per client at the reference volume, v. */
  variablePerClient: number;
  /** Reference client count where v was observed. Default 1. */
  referenceClients?: number;
  /**
   * Scale exponent β for variable cost. 1 = linear (default).
   * <1 = economies of scale, >1 = diseconomies. Should be fitted from data,
   * not assumed (finding M2).
   */
  scaleExponent?: number;
}

function check(model: CostModel): Required<CostModel> {
  const m = {
    fixedMonthly: model.fixedMonthly,
    variablePerClient: model.variablePerClient,
    referenceClients: model.referenceClients ?? 1,
    scaleExponent: model.scaleExponent ?? 1,
  };
  if (m.fixedMonthly < 0 || m.variablePerClient < 0) throw new RangeError('Costs must be ≥ 0');
  if (m.referenceClients <= 0) throw new RangeError('referenceClients must be > 0');
  if (m.scaleExponent <= 0) throw new RangeError('scaleExponent must be > 0');
  return m;
}

/** Total variable cost V(n). */
export function variableCost(n: number, model: CostModel): number {
  const m = check(model);
  if (n <= 0) return 0;
  return m.variablePerClient * m.referenceClients * Math.pow(n / m.referenceClients, m.scaleExponent);
}

/** Total monthly cost TC(n) = F + V(n). */
export function totalCost(n: number, model: CostModel): number {
  return check(model).fixedMonthly + variableCost(n, model);
}

/** Cost per client TC(n)/n. */
export function costPerClient(n: number, model: CostModel): number {
  if (n <= 0) throw new RangeError('n must be > 0');
  return totalCost(n, model) / n;
}

/** Minimum price per client to hit a target margin m (e.g. 0.15) at volume n. */
export function minimumPrice(n: number, model: CostModel, targetMargin: number): number {
  return costPerClient(n, model) * (1 + targetMargin);
}

/** Contribution margin per client = ARPU − marginal variable cost at n. */
export function contributionMarginPerClient(n: number, arpu: number, model: CostModel): number {
  if (n <= 0) throw new RangeError('n must be > 0');
  return arpu - variableCost(n, model) / n;
}

/**
 * Break-even client count: smallest whole n with ARPU·n ≥ TC(n).
 * Uses the closed form when β = 1, otherwise a scan up to maxClients.
 * Returns null when break-even is not reachable in range.
 */
export function breakEvenClients(arpu: number, model: CostModel, maxClients = 1_000_000): number | null {
  const m = check(model);
  if (arpu <= 0) return null;
  if (m.scaleExponent === 1) {
    const unitMargin = arpu - m.variablePerClient;
    if (unitMargin <= 0) return null;
    // Small epsilon guards against floating-point error when F/margin is a whole number.
    const n = Math.ceil(m.fixedMonthly / unitMargin - 1e-9);
    return Math.max(1, n);
  }
  for (let n = 1; n <= maxClients; n++) {
    if (arpu * n >= totalCost(n, model)) return n;
  }
  return null;
}

/**
 * v1's cost function, kept ONLY so tests can document finding M1.
 * Do not use for decisions.
 * @deprecated
 */
export function legacyV1TotalCost(n: number, p: { K: number; alpha: number; c: number; beta: number }): number {
  const safeN = Math.max(1, n);
  return p.K * Math.pow(safeN, -p.alpha) + p.c * Math.pow(safeN, p.beta);
}
