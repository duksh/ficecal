/**
 * FOCUS 1.5 Contract Commitment dataset: what was agreed, and how far each
 * commitment has been fulfilled according to a Cost and Usage file.
 *
 * Fulfilment rule (FOCUS 1.5 appendix "Contract Commitments", "Commitment
 * Categorization"): Spend commitments are measured in cost, Usage commitments
 * in quantity.
 *   Spend: applied = Σ ContractApplied.Elements[].ContractCommitmentAppliedCost
 *          target  = ContractCommitmentCost (both in BillingCurrency)
 *   Usage: applied = Σ ContractCommitmentAppliedQuantity with the same unit
 *          target  = ContractCommitmentQuantity (ContractCommitmentUnit)
 * Pace compares fulfilment with the share of the commitment period that has
 * passed by the last ChargePeriodEnd in the Cost and Usage data (not today's
 * date, so a result can be reproduced from the files alone).
 */
import { CsvParser } from './csv';
import { DATASETS } from './spec';
import { RuleChecker } from './rules';
import type { ConformanceReport } from './conformance';
import { checkHeader, RowValidator, parseNumber, type HeaderReport, type RowIssue } from './validate';

export interface Commitment {
  id: string;
  contractId: string;
  description: string;
  type: string;
  category: string; // Spend | Usage
  model: string; // Continuous | Discontinuous
  benefitCategory: string;
  fulfillmentInterval: string;
  lifecycleStatus: string;
  paymentModel: string;
  serviceProvider: string;
  invoiceIssuer: string;
  billingCurrency: string;
  cost: number | null;
  quantity: number | null;
  unit: string;
  discountPercentage: number | null;
  periodStart: string;
  periodEnd: string;
  durationType: string;
}

export interface ContractCommitmentReport {
  dataset: 'contract-commitment';
  focusVersion: string;
  rowCount: number;
  header: HeaderReport;
  issues: RowIssue[];
  conforms: boolean;
  commitments: Commitment[];
  /** Committed cost by BillingCurrency and lifecycle status. */
  costByStatus: Record<string, Record<string, number>>;
  /** Results against the official FOCUS 1.5 requirements model. */
  conformance: ConformanceReport;
}

/** Sums of ContractApplied elements in a Cost and Usage file, per ContractCommitmentId. */
export interface AppliedTotals {
  contractId: string;
  /** Applied cost by BillingCurrency. */
  costByCurrency: Record<string, number>;
  /** Applied quantity by unit. */
  quantityByUnit: Record<string, number>;
  rows: number;
}

const num = (v: string) => {
  const n = parseNumber(v);
  return n === null || Number.isNaN(n) ? null : n;
};

export class ContractCommitmentAnalyser {
  private parser = new CsvParser((r) => this.addRecord(r));
  private header: string[] | null = null;
  private headerReport: HeaderReport | null = null;
  private validator: RowValidator | null = null;
  private idx: Record<string, number> = {};
  private rows = 0;
  private commitments: Commitment[] = [];
  private rules: RuleChecker | null = null;

  feed(chunk: string) {
    this.parser.feed(chunk);
  }

  addRecord(r: string[]) {
    const ds = DATASETS['contract-commitment'];
    if (!this.header) {
      this.header = r;
      this.headerReport = checkHeader(r, ds);
      this.validator = new RowValidator(r, ds);
      r.forEach((h, i) => (this.idx[h.trim()] = i));
      this.rules = new RuleChecker('ContractCommitment', r);
      return;
    }
    this.rows++;
    if (r.length !== this.header.length) this.validator!.wrongWidth(this.rows, r.length, this.header.length);
    this.validator!.check(r, this.rows);
    this.rules!.check(r, this.rows);
    const g = (c: string) => {
      const i = this.idx[c];
      return i === undefined ? '' : (r[i] ?? '');
    };
    this.commitments.push({
      id: g('ContractCommitmentId'),
      contractId: g('ContractId'),
      description: g('ContractCommitmentDescription'),
      type: g('ContractCommitmentType'),
      category: g('ContractCommitmentCategory'),
      model: g('ContractCommitmentModel'),
      benefitCategory: g('ContractCommitmentBenefitCategory'),
      fulfillmentInterval: g('ContractCommitmentFulfillmentInterval'),
      lifecycleStatus: g('ContractCommitmentLifecycleStatus'),
      paymentModel: g('ContractCommitmentPaymentModel'),
      serviceProvider: g('ServiceProviderName'),
      invoiceIssuer: g('InvoiceIssuerName'),
      billingCurrency: g('BillingCurrency'),
      cost: num(g('ContractCommitmentCost')),
      quantity: num(g('ContractCommitmentQuantity')),
      unit: g('ContractCommitmentUnit'),
      discountPercentage: num(g('ContractCommitmentDiscountPercentage')),
      periodStart: g('ContractCommitmentPeriodStart'),
      periodEnd: g('ContractCommitmentPeriodEnd'),
      durationType: g('ContractCommitmentDurationType'),
    });
  }

  finish(): ContractCommitmentReport {
    this.parser.end();
    if (!this.header || !this.headerReport) throw new Error('The file is empty. A FOCUS file starts with a header row of column names.');
    const issues = this.validator!.result();
    const costByStatus: ContractCommitmentReport['costByStatus'] = {};
    for (const c of this.commitments) {
      if (c.cost === null) continue;
      const cur = (costByStatus[c.billingCurrency || '(none)'] ??= {});
      cur[c.lifecycleStatus || '(blank)'] = (cur[c.lifecycleStatus || '(blank)'] ?? 0) + c.cost;
    }
    return {
      dataset: 'contract-commitment',
      focusVersion: '1.5',
      rowCount: this.rows,
      header: this.headerReport,
      issues,
      conforms: this.headerReport.missing.Mandatory.length === 0 && !issues.some((i) => i.severity === 'error'),
      commitments: this.commitments,
      costByStatus,
      conformance: this.rules!.finish(),
    };
  }
}

export function analyseContractCommitmentCsv(text: string): ContractCommitmentReport {
  const a = new ContractCommitmentAnalyser();
  a.feed(text);
  return a.finish();
}

/** Read one ContractApplied cell into running totals. Bad JSON is skipped (the validator reports it). */
export function addContractApplied(totals: Record<string, AppliedTotals>, cell: string, billingCurrency: string): void {
  if (!cell) return;
  let obj: unknown;
  try {
    obj = JSON.parse(cell);
  } catch {
    return;
  }
  const elements = (obj as { Elements?: unknown })?.Elements;
  if (!Array.isArray(elements)) return;
  for (const e of elements as Record<string, unknown>[]) {
    const id = typeof e.ContractCommitmentId === 'string' ? e.ContractCommitmentId : null;
    if (!id) continue;
    const t = (totals[id] ??= { contractId: String(e.ContractId ?? ''), costByCurrency: {}, quantityByUnit: {}, rows: 0 });
    t.rows++;
    const cost = e.ContractCommitmentAppliedCost;
    if (typeof cost === 'number' && Number.isFinite(cost)) t.costByCurrency[billingCurrency] = (t.costByCurrency[billingCurrency] ?? 0) + cost;
    const q = e.ContractCommitmentAppliedQuantity;
    const unit = typeof e.ContractCommitmentAppliedUnit === 'string' ? e.ContractCommitmentAppliedUnit : '';
    if (typeof q === 'number' && Number.isFinite(q)) t.quantityByUnit[unit] = (t.quantityByUnit[unit] ?? 0) + q;
  }
}

export type FulfilmentStatus = 'fulfilled' | 'on-track' | 'behind' | 'not-started' | 'ended-short' | 'no-data' | 'not-measurable';

export interface Fulfilment {
  commitment: Commitment;
  /** Measured in cost (Spend) or quantity (Usage). */
  measure: 'cost' | 'quantity';
  unit: string;
  target: number | null;
  applied: number;
  /** applied ÷ target. */
  fulfilled: number | null;
  /** Share of the commitment period passed at asOf, 0..1. */
  elapsed: number | null;
  /** Straight-line projection of applied at period end. */
  projected: number | null;
  status: FulfilmentStatus;
  note?: string;
}

const time = (s: string) => (s ? Date.parse(s.length === 10 ? `${s}T00:00:00Z` : s) : NaN);

/**
 * Fulfilment of each commitment against ContractApplied totals.
 * asOf: ISO date-time the usage data runs to (last ChargePeriodEnd).
 * Pace tolerance: "behind" when fulfilment is more than 5 points under the elapsed share.
 */
export function fulfilment(commitments: Commitment[], applied: Record<string, AppliedTotals>, asOf: string | null): Fulfilment[] {
  const now = asOf ? time(asOf) : NaN;
  return commitments.map((c): Fulfilment => {
    const measure = c.category === 'Usage' ? 'quantity' : 'cost';
    const unit = measure === 'cost' ? c.billingCurrency : c.unit;
    const target = measure === 'cost' ? c.cost : c.quantity;
    const t = applied[c.id];
    const got = t ? (measure === 'cost' ? (t.costByCurrency[c.billingCurrency] ?? 0) : (t.quantityByUnit[c.unit] ?? 0)) : 0;
    const start = time(c.periodStart);
    const end = time(c.periodEnd);
    const elapsed = Number.isFinite(now) && Number.isFinite(start) && Number.isFinite(end) && end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : null;
    const fulfilled = target && target > 0 ? got / target : null;
    const projected = elapsed && elapsed > 0 ? got / elapsed : null;
    const base = { commitment: c, measure, unit, target, applied: got, fulfilled, elapsed, projected } as const;
    if (!t && elapsed === 0) return { ...base, status: 'not-started', note: 'The commitment period starts after the usage data ends.' };
    if (!t) return { ...base, status: 'no-data', note: 'No Cost and Usage rows mention this commitment in ContractApplied.' };
    if (fulfilled === null) return { ...base, status: 'not-measurable', note: `No ${measure === 'cost' ? 'ContractCommitmentCost' : 'ContractCommitmentQuantity'} to measure against.` };
    const notes: string[] = [];
    const others = measure === 'cost' ? Object.keys(t.costByCurrency).filter((k) => k !== c.billingCurrency) : Object.keys(t.quantityByUnit).filter((k) => k !== c.unit);
    if (others.length) notes.push(`Applied amounts in ${others.join(', ')} are not counted: they do not match ${unit}.`);
    if (c.model === 'Continuous') notes.push(`Continuous (${c.fulfillmentInterval || 'interval'}) commitments are use-it-or-lose-it: falling behind means unused capacity that cannot be recovered later.`);
    const with_ = (status: FulfilmentStatus): Fulfilment => ({ ...base, status, ...(notes.length ? { note: notes.join(' ') } : {}) });
    if (fulfilled >= 1) return with_('fulfilled');
    if (elapsed === null) return { ...base, status: 'not-measurable', note: 'Commitment period or usage date missing.' };
    if (elapsed === 0) return with_('not-started');
    if (elapsed >= 1) return with_('ended-short');
    return with_(fulfilled + 0.05 < elapsed ? 'behind' : 'on-track');
  });
}

/** ContractCommitmentIds that usage was applied to but that the Contract Commitment file does not list. */
export function unmatchedApplied(commitments: Commitment[], applied: Record<string, AppliedTotals>): string[] {
  const known = new Set(commitments.map((c) => c.id));
  return Object.keys(applied).filter((id) => !known.has(id)).sort();
}
