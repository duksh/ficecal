/**
 * FOCUS 1.5 Invoice Detail dataset: the invoices an invoice issuer sent, and
 * whether they agree with the Cost and Usage data (the "Invoice
 * Reconciliation" supported feature).
 *
 * Join (Invoice Detail dataset, Relationships): InvoiceIssuerName + InvoiceId.
 * Both sides are summed per invoice and BillingCurrency before comparing,
 * because the two datasets have different grains.
 */
import type { DatasetBase } from './datasetReader';

export type InvoiceStatus = 'Open' | 'Issued' | 'Voided' | 'Mixed' | string;

export interface Invoice {
  issuer: string;
  invoiceId: string;
  /** InvoiceIssueStatus; "Mixed" when lines disagree. */
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  /** The invoice this one adjusts, when ReferenceInvoiceId differs from InvoiceId. */
  adjusts: string | null;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  /** BilledCost by BillingCurrency. */
  totals: Record<string, number>;
  /** BilledCost by ChargeCategory, all currencies (use only when there is one currency). */
  byChargeCategory: Record<string, number>;
  /** PaymentCurrencyBilledCost by PaymentCurrency, when given. */
  paymentTotals: Record<string, number>;
  purchaseOrders: string[];
  lines: number;
}

export interface InvoiceDetailReport extends DatasetBase {
  dataset: 'invoice-detail';
  invoices: Invoice[];
}

/** BilledCost in a Cost and Usage file for one issuer, invoice and currency. */
export interface UsageInvoiceTotal {
  issuer: string;
  /** '' when the rows carry no InvoiceId yet. */
  invoiceId: string;
  currency: string;
  billed: number;
  rows: number;
}

export type ReconcileStatus = 'match' | 'differs' | 'not-in-usage' | 'not-in-invoices' | 'voided';

export interface ReconcileRow {
  issuer: string;
  invoiceId: string;
  currency: string;
  status: ReconcileStatus;
  invoiceStatus: InvoiceStatus | null;
  invoiced: number | null;
  usage: number | null;
  /** invoiced − usage. */
  difference: number | null;
}

export interface Reconciliation {
  rows: ReconcileRow[];
  /** Cost and Usage BilledCost with no InvoiceId, by currency. */
  notYetInvoiced: Record<string, number>;
  /** Did the usage file have InvoiceId at all? */
  usageHasInvoiceIds: boolean;
}

/** Amounts within half a cent are the same amount. */
export const SAME_AMOUNT = 0.005;
const key = (issuer: string, id: string, cur: string) => `${issuer}\u0000${id}\u0000${cur}`;

export function reconcileInvoices(invoices: Invoice[], usage: UsageInvoiceTotal[]): Reconciliation {
  const used = new Map<string, UsageInvoiceTotal>();
  const notYetInvoiced: Record<string, number> = {};
  for (const u of usage) {
    if (!u.invoiceId) notYetInvoiced[u.currency] = (notYetInvoiced[u.currency] ?? 0) + u.billed;
    else used.set(key(u.issuer, u.invoiceId, u.currency), u);
  }
  const rows: ReconcileRow[] = [];
  const seen = new Set<string>();
  for (const inv of invoices) {
    for (const [currency, invoiced] of Object.entries(inv.totals)) {
      const k = key(inv.issuer, inv.invoiceId, currency);
      seen.add(k);
      const u = used.get(k);
      const usageBilled = u ? u.billed : null;
      const difference = usageBilled === null ? null : invoiced - usageBilled;
      const status: ReconcileStatus =
        inv.status === 'Voided' ? 'voided' : u === undefined ? 'not-in-usage' : Math.abs(difference!) < SAME_AMOUNT ? 'match' : 'differs';
      rows.push({ issuer: inv.issuer, invoiceId: inv.invoiceId, currency, status, invoiceStatus: inv.status, invoiced, usage: usageBilled, difference });
    }
  }
  for (const [k, u] of used) {
    if (seen.has(k)) continue;
    rows.push({ issuer: u.issuer, invoiceId: u.invoiceId, currency: u.currency, status: 'not-in-invoices', invoiceStatus: null, invoiced: null, usage: u.billed, difference: null });
  }
  rows.sort((a, b) => a.issuer.localeCompare(b.issuer) || a.invoiceId.localeCompare(b.invoiceId) || a.currency.localeCompare(b.currency));
  return { rows, notYetInvoiced, usageHasInvoiceIds: used.size > 0 };
}

/** Totals by invoice status and currency: what is owed (Issued), provisional (Open) and cancelled (Voided). */
export function invoiceTotalsByStatus(invoices: Invoice[]): Record<string, Record<string, number>> {
  // Null-prototype maps: statuses and currencies come from the file, so a key such as "__proto__" must stay an ordinary key.
  const out: Record<string, Record<string, number>> = Object.create(null);
  for (const inv of invoices)
    for (const [cur, v] of Object.entries(inv.totals)) {
      const s = (out[inv.status] ??= Object.create(null) as Record<string, number>);
      s[cur] = (s[cur] ?? 0) + v;
    }
  return out;
}
