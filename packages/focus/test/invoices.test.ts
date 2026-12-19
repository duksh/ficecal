import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyseFocusAnyCsv, detectDataset, effectiveStatus, finalShare, finalityOf, invoiceTotalsByStatus, periodCoverage, reconcileInvoices,
  suggestedConditions, summariseConformance, type BillingPeriodReport, type FocusAnyReport, type FocusReport, type InvoiceDetailReport,
} from '../src';

const FIX = fileURLToPath(new URL('./fixtures/focus-spec-v1.5', import.meta.url));
const SAMPLES = fileURLToPath(new URL('../../../apps/web/public/samples', import.meta.url));
const read = (dir: string, f: string) => analyseFocusAnyCsv(readFileSync(join(dir, f), 'utf8'));

function asInvoices(r: FocusAnyReport): InvoiceDetailReport {
  if (r.dataset !== 'invoice-detail') throw new Error(`expected invoice-detail, got ${r.dataset}`);
  return r;
}
function asPeriods(r: FocusAnyReport): BillingPeriodReport {
  if (r.dataset !== 'billing-period') throw new Error(`expected billing-period, got ${r.dataset}`);
  return r;
}
function asUsage(r: FocusAnyReport): FocusReport {
  if (r.dataset !== 'cost-and-usage') throw new Error(`expected cost-and-usage, got ${r.dataset}`);
  return r;
}

describe('FOCUS 1.5 Invoice Detail', () => {
  it('is told apart from Cost and Usage by its columns', () => {
    expect(detectDataset(['BilledCost', 'InvoiceId', 'InvoiceIssueStatus', 'PaymentTerms'])).toBe('invoice-detail');
    expect(detectDataset(['BilledCost', 'EffectiveCost', 'InvoiceId'])).toBe('cost-and-usage');
    expect(detectDataset(['BillingPeriodStart', 'BillingPeriodStatus', 'InvoiceIssuerName'])).toBe('billing-period');
  });

  it('every official Invoice Detail example passes every rule it can check', () => {
    for (const f of ['invoice_detail_scenario_1.csv', 'invoice_detail_scenario_2.csv', 'invoice_detail_scenario_3.csv']) {
      const rep = asInvoices(read(FIX, f));
      expect(rep.issues.filter((i) => i.severity === 'error'), f).toEqual([]);
      const s = summariseConformance(rep.conformance, new Set(suggestedConditions(rep.conformance)));
      expect(s.checked, f).toBeGreaterThan(50);
      expect(s.errors + s.warnings, f).toBe(0);
    }
  });

  it('follows an adjustment back to the invoice it corrects', () => {
    const rep = asInvoices(read(FIX, 'invoice_detail_scenario_3.csv'));
    const feb = rep.invoices.find((i) => i.invoiceId === 'INV-FEB')!;
    expect(feb.adjusts).toBe('INV-JAN');
    expect(feb.totals.USD).toBeCloseTo(-50);
    expect(rep.invoices.find((i) => i.invoiceId === 'INV-JAN')!.adjusts).toBeNull();
  });

  it('reconciles the sample invoices with the sample usage', () => {
    const inv = asInvoices(read(SAMPLES, 'focus-1.5-invoice-detail-sample.csv'));
    const usage = asUsage(read(SAMPLES, 'focus-1.5-sample.csv'));
    const rec = reconcileInvoices(inv.invoices, usage.billedByInvoice);
    expect(rec.usageHasInvoiceIds).toBe(true);
    const byId = Object.fromEntries(rec.rows.map((r) => [r.invoiceId, r]));
    // October carries a 100 support line that the usage file does not.
    expect(byId['INV-AW-2025-10']).toMatchObject({ status: 'differs', invoiceStatus: 'Issued' });
    expect(byId['INV-AW-2025-10']!.difference).toBeCloseTo(100);
    expect(byId['INV-AW-2025-11']).toMatchObject({ status: 'match', invoiceStatus: 'Open' });
    // The November credit has no invoice yet.
    expect(rec.notYetInvoiced.USD).toBeCloseTo(-150);
    const totals = invoiceTotalsByStatus(inv.invoices);
    expect(Object.keys(totals).sort()).toEqual(['Issued', 'Open']);
  });

  it('marks invoices missing on either side, and leaves voided ones out of the match', () => {
    const base = { issueDate: '', dueDate: '', paymentTerms: '', adjusts: null, billingPeriodStart: '', billingPeriodEnd: '', byChargeCategory: {}, paymentTotals: {}, purchaseOrders: [], lines: 1 };
    const rec = reconcileInvoices(
      [
        { ...base, issuer: 'A', invoiceId: 'X', status: 'Issued', totals: { USD: 10 } },
        { ...base, issuer: 'A', invoiceId: 'V', status: 'Voided', totals: { USD: 5 } },
      ],
      [
        { issuer: 'A', invoiceId: 'V', currency: 'USD', billed: 5, rows: 1 },
        { issuer: 'A', invoiceId: 'Y', currency: 'USD', billed: 7, rows: 2 },
      ],
    );
    expect(rec.rows.map((r) => [r.invoiceId, r.status])).toEqual([['V', 'voided'], ['X', 'not-in-usage'], ['Y', 'not-in-invoices']]);
  });
});

describe('FOCUS 1.5 Billing Period', () => {
  it('reads the sample and passes every official rule it can check', () => {
    const rep = asPeriods(read(SAMPLES, 'focus-1.5-billing-period-sample.csv'));
    expect(rep.periods.map((p) => [p.start.slice(0, 7), p.status])).toEqual([['2025-10', 'Closed'], ['2025-11', 'Open']]);
    const declared = new Set(suggestedConditions(rep.conformance));
    expect(rep.conformance.results.filter((r) => effectiveStatus(r, declared) === 'fail')).toEqual([]);
  });

  it('says how much of the usage is final', () => {
    const periods = asPeriods(read(SAMPLES, 'focus-1.5-billing-period-sample.csv')).periods;
    const usage = asUsage(read(SAMPLES, 'focus-1.5-sample.csv'));
    const inv = asInvoices(read(SAMPLES, 'focus-1.5-invoice-detail-sample.csv'));
    const cov = periodCoverage(periods, usage.billedByPeriod, inv.invoices);
    expect(cov.map((c) => c.finality)).toEqual(['final', 'preliminary']);
    expect(cov.every((c) => c.warnings.length === 0)).toBe(true);
    const share = finalShare(cov).USD!;
    expect(share.final).toBeGreaterThan(0);
    expect(share.final).toBeLessThan(share.total);
  });

  it('warns when a closed period still has open invoices, or a period is missing', () => {
    const p = { issuer: 'A', end: '2025-02-01T00:00:00Z', created: '', lastUpdated: '' };
    const inv = { issuer: 'A', invoiceId: 'I', status: 'Open', issueDate: '', dueDate: '', paymentTerms: '', adjusts: null, billingPeriodStart: '2025-01-01T00:00:00.000Z', billingPeriodEnd: '', totals: {}, byChargeCategory: {}, paymentTotals: {}, purchaseOrders: [], lines: 1 };
    const cov = periodCoverage(
      [{ ...p, start: '2025-01-01T00:00:00Z', status: 'Closed' }],
      [{ issuer: 'A', periodStart: '2025-03-01T00:00:00Z', periodEnd: '', currency: 'USD', billed: 1, rows: 1 }],
      [inv],
    );
    expect(cov).toHaveLength(2);
    expect(cov[0]!.warnings[0]).toMatch(/Closed, but 1 invoice is still Open/);
    expect(cov[1]!.warnings).toEqual(['Not in the Billing Period file.']);
    expect(finalityOf(null)).toBe('unknown');
  });
});

describe('file values used as keys', () => {
  it('keeps "__proto__" an ordinary status and leaves Object.prototype alone', () => {
    const base = { issuer: 'A', issueDate: '', dueDate: '', paymentTerms: '', adjusts: null, billingPeriodStart: '', billingPeriodEnd: '', byChargeCategory: {}, paymentTotals: {}, purchaseOrders: [], lines: 1 };
    const out = invoiceTotalsByStatus([{ ...base, invoiceId: 'X', status: '__proto__', totals: { polluted: 1 } }]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(out['__proto__']!.polluted).toBe(1);
  });
});
