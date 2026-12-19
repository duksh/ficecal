/**
 * FOCUS 1.5 Billing Period dataset: which billing periods are final.
 *
 * BillingPeriodStatus "Closed" means all anticipated invoices have been issued
 * and the delivered data is finalized; "Open" means records may still change.
 * Join (Billing Period dataset, Relationships): BillingPeriodStart +
 * InvoiceIssuerName, to Cost and Usage and to Invoice Detail.
 */
import type { DatasetBase } from './datasetReader';
import type { Invoice } from './invoices';

export interface BillingPeriod {
  issuer: string;
  start: string;
  end: string;
  status: string;
  created: string;
  lastUpdated: string;
}

export interface BillingPeriodReport extends DatasetBase {
  dataset: 'billing-period';
  periods: BillingPeriod[];
}

/** BilledCost in a Cost and Usage file for one issuer, billing period and currency. */
export interface UsagePeriodTotal {
  issuer: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  billed: number;
  rows: number;
}

export type Finality = 'final' | 'preliminary' | 'unknown';

export interface PeriodCoverage {
  issuer: string;
  periodStart: string;
  /** BillingPeriodStatus, or null when the Billing Period file has no such period. */
  status: string | null;
  finality: Finality;
  /** Cost and Usage BilledCost by currency (empty without a usage file). */
  billed: Record<string, number>;
  /** Invoices for this period, by InvoiceIssueStatus (empty without an invoice file). */
  invoices: Record<string, number>;
  /** A closed period should have every invoice issued; this lists the ones that are not. */
  warnings: string[];
}

const time = (s: string) => Date.parse(s);
/** Same instant, whatever the writing (2025-10-01T00:00:00Z vs 2025-10-01T00:00:00.000Z). */
const sameStart = (a: string, b: string) => a === b || (!Number.isNaN(time(a)) && time(a) === time(b));

export function finalityOf(status: string | null): Finality {
  return status === 'Closed' ? 'final' : status === 'Open' ? 'preliminary' : 'unknown';
}

/**
 * One row per billing period found in any of the files: its status, the usage
 * billed in it, and the invoices for it, with checks that the three agree.
 */
export function periodCoverage(periods: BillingPeriod[], usage: UsagePeriodTotal[] = [], invoices: Invoice[] = []): PeriodCoverage[] {
  const out: PeriodCoverage[] = [];
  const find = (issuer: string, start: string) => out.find((c) => c.issuer === issuer && sameStart(c.periodStart, start));
  const ensure = (issuer: string, start: string) => {
    let c = find(issuer, start);
    if (!c) out.push((c = { issuer, periodStart: start, status: null, finality: 'unknown', billed: {}, invoices: {}, warnings: [] }));
    return c;
  };
  for (const p of periods) {
    const c = ensure(p.issuer, p.start);
    c.status = p.status;
    c.finality = finalityOf(p.status);
  }
  for (const u of usage) {
    const c = ensure(u.issuer, u.periodStart);
    c.billed[u.currency] = (c.billed[u.currency] ?? 0) + u.billed;
  }
  for (const inv of invoices) {
    const c = ensure(inv.issuer, inv.billingPeriodStart);
    c.invoices[inv.status] = (c.invoices[inv.status] ?? 0) + 1;
  }
  for (const c of out) {
    const open = c.invoices.Open ?? 0;
    if (c.status === 'Closed' && open > 0)
      c.warnings.push(`Closed, but ${open} invoice${open === 1 ? ' is' : 's are'} still Open. A closed period should have every invoice issued.`);
    if (periods.length > 0 && c.status === null) c.warnings.push('Not in the Billing Period file.');
  }
  return out.sort((a, b) => a.periodStart.localeCompare(b.periodStart) || a.issuer.localeCompare(b.issuer));
}

/** Share of usage BilledCost (per currency) that sits in closed, final periods. */
export function finalShare(coverage: PeriodCoverage[]): Record<string, { final: number; total: number }> {
  const out: Record<string, { final: number; total: number }> = {};
  for (const c of coverage)
    for (const [cur, v] of Object.entries(c.billed)) {
      const s = (out[cur] ??= { final: 0, total: 0 });
      s.total += v;
      if (c.finality === 'final') s.final += v;
    }
  return out;
}
