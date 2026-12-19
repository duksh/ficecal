/**
 * Reads a FOCUS 1.5 Contract Commitment file. Kept apart from contracts.ts so
 * that pages using only the fulfilment helpers do not load the readers or the
 * requirements model.
 */
import { CsvParser } from './csv';
import { DATASETS } from './spec';
import { RuleChecker } from './rules';
import { checkHeader, RowValidator, parseNumber, type HeaderReport } from './validate';
import type { Commitment, ContractCommitmentReport } from './contracts';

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
