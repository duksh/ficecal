/** Reads a FOCUS 1.5 Invoice Detail file into invoices (see invoices.ts). */
import { DatasetReader, type Cell } from './datasetReader';
import { parseNumber } from './validate';
import type { Invoice, InvoiceDetailReport } from './invoices';

const num = (v: string) => {
  const n = parseNumber(v);
  return n === null || Number.isNaN(n) ? 0 : n;
};
const add = (o: Record<string, number>, k: string, v: number) => (o[k] = (o[k] ?? 0) + v);

export class InvoiceDetailAnalyser extends DatasetReader {
  private invoices = new Map<string, Invoice>();

  constructor() {
    super('invoice-detail', 'InvoiceDetail');
  }

  protected onRow(g: Cell) {
    const issuer = g('InvoiceIssuerName');
    const invoiceId = g('InvoiceId');
    const k = `${issuer}\u0000${invoiceId}`;
    let inv = this.invoices.get(k);
    if (!inv) {
      inv = {
        issuer, invoiceId, status: g('InvoiceIssueStatus'), issueDate: g('InvoiceIssueDate'), dueDate: g('PaymentDueDate'),
        paymentTerms: g('PaymentTerms'), adjusts: null, billingPeriodStart: g('BillingPeriodStart'), billingPeriodEnd: g('BillingPeriodEnd'),
        totals: {}, byChargeCategory: {}, paymentTotals: {}, purchaseOrders: [], lines: 0,
      };
      this.invoices.set(k, inv);
    }
    if (inv.status !== g('InvoiceIssueStatus')) inv.status = 'Mixed';
    const ref = g('ReferenceInvoiceId');
    if (ref && ref !== invoiceId) inv.adjusts = ref;
    const billed = num(g('BilledCost'));
    add(inv.totals, g('BillingCurrency') || '(none)', billed);
    add(inv.byChargeCategory, g('ChargeCategory') || '(blank)', billed);
    const pc = g('PaymentCurrency');
    if (pc) add(inv.paymentTotals, pc, num(g('PaymentCurrencyBilledCost')));
    const po = g('PurchaseOrderNumber');
    if (po && !inv.purchaseOrders.includes(po)) inv.purchaseOrders.push(po);
    inv.lines++;
  }

  finish(): InvoiceDetailReport {
    const base = this.base();
    const invoices = [...this.invoices.values()].sort(
      (a, b) => a.billingPeriodStart.localeCompare(b.billingPeriodStart) || a.issuer.localeCompare(b.issuer) || a.invoiceId.localeCompare(b.invoiceId),
    );
    return { dataset: 'invoice-detail', ...base, invoices };
  }
}
