/**
 * One-call analysis of a FOCUS 1.5 Cost and Usage CSV. Works on a string or a
 * stream of text chunks, so large files never have to sit in memory twice.
 */
import { effectiveCostPerMillionTokens, focusCacheHitRate, focusCacheCostEfficiency, inputOutputRatioByModel, isTokenUnit } from '@ficecal/engine';
import { CsvParser } from './csv';
import { checkHeader, RowValidator, type HeaderReport, type RowIssue } from './validate';
import { FocusAggregator, savings, type CurrencySummary } from './aggregate';
import { FOCUS_VERSION, detectDataset, type DatasetId } from './spec';
import { type AppliedTotals, type ContractCommitmentReport } from './contracts';
import { ContractCommitmentAnalyser } from './contractAnalyser';
import { SkuPriceAnalyser, type PriceObservation, type SkuPriceReport } from './skuPrices';
import { RuleChecker } from './rules';
import type { ConformanceReport } from './conformance';
import type { InvoiceDetailReport, UsageInvoiceTotal } from './invoices';
import type { BillingPeriodReport, UsagePeriodTotal } from './billingPeriods';
import { InvoiceDetailAnalyser } from './invoiceAnalyser';
import { BillingPeriodAnalyser } from './billingPeriodAnalyser';

export interface TokenSummary {
  tokenRows: number;
  tokens: number;
  effectiveCost: number;
  costPerMillionTokens: number | null;
  cacheHitRate: number | null;
  /** 1 − actual input cost ÷ uncached-equivalent cost (Tokenomics Foundation, provisional). */
  cacheCostEfficiency: number | null;
  inputOutputRatioByModel: Record<string, number | null>;
  costByModel: Record<string, number>;
}

export interface FocusReport {
  dataset: 'cost-and-usage';
  focusVersion: string;
  rowCount: number;
  header: HeaderReport;
  issues: RowIssue[];
  /** True when all Mandatory columns exist and no row check failed. */
  conforms: boolean;
  currencies: (CurrencySummary & { savings: ReturnType<typeof savings> })[];
  tokens: TokenSummary | null;
  /** ContractApplied totals per ContractCommitmentId (empty when the column is absent). */
  contractApplied: Record<string, AppliedTotals>;
  /** How far the usage data runs (latest ChargePeriodEnd), or null. */
  lastChargePeriodEnd: string | null;
  /** Unit prices charged per SkuPriceId, for checking against a SKU Price file. */
  priceObservations: PriceObservation[];
  /** True when the file had too many distinct prices to keep them all. */
  priceObservationsTruncated: boolean;
  /** BilledCost per invoice (for reconciling with an Invoice Detail file). */
  billedByInvoice: UsageInvoiceTotal[];
  /** BilledCost per billing period (for a Billing Period file). */
  billedByPeriod: UsagePeriodTotal[];
  /** Results against the official FOCUS 1.5 requirements model. */
  conformance: ConformanceReport;
}

/** A report for whichever FOCUS dataset a file holds. */
export type FocusAnyReport = FocusReport | ContractCommitmentReport | SkuPriceReport | InvoiceDetailReport | BillingPeriodReport;

/** Every FOCUS dataset FiceCal reads. */
export type { DatasetId };

export class FocusAnalyser {
  private parser: CsvParser;
  private header: string[] | null = null;
  private validator: RowValidator | null = null;
  private aggregator: FocusAggregator | null = null;
  private rows = 0;
  private headerReport: HeaderReport | null = null;
  private rules: RuleChecker | null = null;

  constructor() {
    this.parser = new CsvParser((r) => this.onRecord(r));
  }

  feed(chunk: string) {
    this.parser.feed(chunk);
  }

  /** Add one record (header first, then rows) that was read some other way, e.g. from Parquet. */
  addRecord(r: string[]) {
    this.onRecord(r);
  }

  private onRecord(r: string[]) {
    if (!this.header) {
      this.header = r;
      this.headerReport = checkHeader(r);
      this.validator = new RowValidator(r);
      this.aggregator = new FocusAggregator(r);
      this.rules = new RuleChecker('CostAndUsage', r);
      return;
    }
    this.rows++;
    const rowNumber = this.rows;
    if (r.length !== this.header.length) this.validator!.wrongWidth(rowNumber, r.length, this.header.length);
    this.validator!.check(r, rowNumber);
    this.rules!.check(r, rowNumber);
    this.aggregator!.add(r);
  }

  finish(): FocusReport {
    this.parser.end();
    if (!this.header || !this.headerReport) throw new Error('The file is empty. A FOCUS file starts with a header row of column names.');
    const issues = this.validator!.result();
    const currencies = this.aggregator!.summaries().map((c) => ({ ...c, savings: savings(c.comparison) }));
    return {
      dataset: 'cost-and-usage',
      focusVersion: FOCUS_VERSION,
      rowCount: this.rows,
      header: this.headerReport,
      issues,
      conforms: this.headerReport.missing.Mandatory.length === 0 && !issues.some((i) => i.severity === 'error'),
      currencies,
      tokens: summariseTokens(this.aggregator!.tokenRows),
      contractApplied: this.aggregator!.contractApplied,
      lastChargePeriodEnd: this.aggregator!.lastChargePeriodEnd,
      priceObservations: this.aggregator!.priceObservations(),
      priceObservationsTruncated: this.aggregator!.priceObservationsTruncated,
      billedByInvoice: Object.values(this.aggregator!.billedByInvoice),
      billedByPeriod: Object.values(this.aggregator!.billedByPeriod),
      conformance: this.rules!.finish(),
    };
  }
}

function summariseTokens(rows: FocusAggregator['tokenRows']): TokenSummary | null {
  const t = rows.filter((r) => r.ConsumedQuantity !== null && isTokenUnit(r.ConsumedUnit));
  if (t.length === 0) return null;
  const costByModel: Record<string, number> = {};
  for (const r of t) {
    const id = r.SkuPriceDetails?.ModelId ?? 'unknown model';
    costByModel[id] = (costByModel[id] ?? 0) + r.EffectiveCost;
  }
  return {
    tokenRows: t.length,
    tokens: t.reduce((s, r) => s + (r.ConsumedQuantity ?? 0), 0),
    effectiveCost: t.reduce((s, r) => s + r.EffectiveCost, 0),
    costPerMillionTokens: effectiveCostPerMillionTokens(t),
    cacheHitRate: focusCacheHitRate(t),
    cacheCostEfficiency: focusCacheCostEfficiency(t),
    inputOutputRatioByModel: inputOutputRatioByModel(t),
    costByModel,
  };
}

export function analyseFocusCsv(text: string): FocusReport {
  const a = new FocusAnalyser();
  a.feed(text);
  return a.finish();
}

/** Stream a File/Blob through the analyser in chunks (browser or Node 20+). */
export async function analyseFocusBlob(blob: Blob, onProgress?: (charsRead: number) => void): Promise<FocusReport> {
  const a = new FocusAnalyser();
  const reader = blob.stream().pipeThrough(new TextDecoderStream()).getReader();
  let chars = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    a.feed(value);
    chars += value.length;
    onProgress?.(chars);
  }
  return a.finish();
}

/**
 * Reads the header first, then hands every record to the analyser for that
 * FOCUS dataset (Cost and Usage, Contract Commitment, SKU Price, Invoice
 * Detail, Billing Period).
 */
export class FocusDatasetRouter {
  private parser = new CsvParser((r) => this.addRecord(r));
  private target: { addRecord(r: string[]): void; finish(): FocusAnyReport } | null = null;

  feed(chunk: string) {
    this.parser.feed(chunk);
  }

  addRecord(r: string[]) {
    if (!this.target) {
      const ds = detectDataset(r);
      if (ds === 'contract-commitment') this.target = new ContractCommitmentAnalyser();
      else if (ds === 'sku-price') this.target = new SkuPriceAnalyser();
      else if (ds === 'invoice-detail') this.target = new InvoiceDetailAnalyser();
      else if (ds === 'billing-period') this.target = new BillingPeriodAnalyser();
      else this.target = new FocusAnalyser();
    }
    this.target.addRecord(r);
  }

  finish(): FocusAnyReport {
    this.parser.end();
    if (!this.target) throw new Error('The file is empty. A FOCUS file starts with a header row of column names.');
    return this.target.finish();
  }
}

export function analyseFocusAnyCsv(text: string): FocusAnyReport {
  const r = new FocusDatasetRouter();
  r.feed(text);
  return r.finish();
}

/** Stream any FOCUS dataset CSV from a Blob. */
export async function analyseFocusAnyBlob(blob: Blob, onProgress?: (charsRead: number) => void): Promise<FocusAnyReport> {
  const a = new FocusDatasetRouter();
  const reader = blob.stream().pipeThrough(new TextDecoderStream()).getReader();
  let chars = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    a.feed(value);
    chars += value.length;
    onProgress?.(chars);
  }
  return a.finish();
}
