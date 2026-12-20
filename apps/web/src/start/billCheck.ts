/**
 * Measured mode for the cloud check: read a FOCUS cost-and-usage file and
 * turn it into the same three answers, labelled "From your bill".
 *
 * What a FOCUS bill measures here (for the currency with the most spend):
 *   monthly bill      = Σ BilledCost ÷ number of billing months
 *   committed share   = EffectiveCost with PricingCategory "Committed"
 *                       ÷ EffectiveCost with "Committed" or "Standard"
 *   cover of steady   = min(1, committed share ÷ steady share)
 *   unused commitment = EffectiveCost with CommitmentDiscountStatus "Unused", per month
 *   utilisation       = used ÷ (used + unused)
 *
 * Still not measured: the steady share (stays Assumed 60%), idle resources,
 * and the share traced to owners (the person answers that question).
 */
import type { FocusAnyReport, FocusReport } from '@ficecal/focus';
import { CURRENCIES, type Currency } from './money';
import { STEADY_SHARE } from './cloudCheck';

export interface MeasuredBill {
  currency: Currency;
  months: number;
  rows: number;
  /** Monthly BilledCost. */
  bill: number;
  /** Committed share of usage spend (0..1), or null with no PricingCategory column. */
  committedShare: number | null;
  /** Commitment cover of steady usage (0..1), or null. */
  cover: number | null;
  unusedPerMonth: number;
  /** Share of commitments used, or null with no commitments. */
  utilisation: number | null;
}

export type BillProblem =
  | { kind: 'dataset'; dataset: string }
  | { kind: 'currency'; currency: string }
  | { kind: 'empty' };

export type BillReading = { ok: true; bill: MeasuredBill } | { ok: false; problem: BillProblem };

export function measureBill(report: FocusAnyReport, steadyShare = STEADY_SHARE.value!): BillReading {
  if (report.dataset !== 'cost-and-usage') return { ok: false, problem: { kind: 'dataset', dataset: report.dataset } };
  const r = report as FocusReport;
  const main = [...r.currencies].sort((a, b) => Math.abs(b.totals.BilledCost) - Math.abs(a.totals.BilledCost))[0];
  if (!main || !(main.totals.BilledCost > 0)) return { ok: false, problem: { kind: 'empty' } };
  if (!(CURRENCIES as string[]).includes(main.currency)) return { ok: false, problem: { kind: 'currency', currency: main.currency } };
  const months = Math.max(1, Object.keys(main.byMonth).filter((m) => m !== '(blank)').length);
  const committed = main.byPricingCategory.Committed ?? 0;
  const standard = main.byPricingCategory.Standard ?? 0;
  const hasPricing = Object.keys(main.byPricingCategory).length > 0 && committed + standard > 0;
  const committedShare = hasPricing ? committed / (committed + standard) : null;
  const { usedEffectiveCost: used, unusedEffectiveCost: unused } = main.commitment;
  return {
    ok: true,
    bill: {
      currency: main.currency as Currency,
      months,
      rows: main.rows,
      bill: main.totals.BilledCost / months,
      committedShare,
      cover: committedShare === null ? null : Math.min(1, committedShare / steadyShare),
      unusedPerMonth: unused / months,
      utilisation: used + unused > 0 ? used / (used + unused) : null,
    },
  };
}
