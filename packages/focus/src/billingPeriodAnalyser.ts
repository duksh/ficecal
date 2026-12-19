/** Reads a FOCUS 1.5 Billing Period file (see billingPeriods.ts). */
import { DatasetReader, type Cell } from './datasetReader';
import type { BillingPeriod, BillingPeriodReport } from './billingPeriods';

export class BillingPeriodAnalyser extends DatasetReader {
  private periods: BillingPeriod[] = [];

  constructor() {
    super('billing-period', 'BillingPeriod');
  }

  protected onRow(g: Cell) {
    this.periods.push({
      issuer: g('InvoiceIssuerName'),
      start: g('BillingPeriodStart'),
      end: g('BillingPeriodEnd'),
      status: g('BillingPeriodStatus'),
      created: g('BillingPeriodCreated'),
      lastUpdated: g('BillingPeriodLastUpdated'),
    });
  }

  finish(): BillingPeriodReport {
    const base = this.base();
    const periods = [...this.periods].sort((a, b) => a.start.localeCompare(b.start) || a.issuer.localeCompare(b.issuer));
    return { dataset: 'billing-period', ...base, periods };
  }
}
