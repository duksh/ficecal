/**
 * FOCUS 1.5 column catalogues: Cost and Usage, Contract Commitment, SKU Price,
 * Invoice Detail, Billing Period.
 * Generated from the official specification by scripts/gen-focus-dataset.mjs
 * (see each JSON for source, commit and CC-BY-4.0 attribution). Do not edit by hand.
 */
import spec from './spec/cost-and-usage-1.5.json';
import ccSpec from './spec/contract-commitment-1.5.json';
import skuSpec from './spec/sku-price-1.5.json';
import invSpec from './spec/invoice-detail-1.5.json';
import bpSpec from './spec/billing-period-1.5.json';

export type FeatureLevel = 'Mandatory' | 'Recommended' | 'Conditional';
export type FocusDataType = 'String' | 'Decimal' | 'JSON' | 'Date/Time';

export interface FocusColumn {
  id: string;
  displayName: string;
  description: string;
  columnType: 'Dimension' | 'Metric';
  featureLevel: FeatureLevel;
  allowsNulls: boolean;
  dataType: FocusDataType;
  versionIntroduced: string;
  allowedValues?: string[];
  allowedValuesByCategory?: Record<string, string[]>;
}

export const FOCUS_VERSION = spec.focusVersion;
export const FOCUS_SPEC_SOURCE = spec.source;
export const FOCUS_SPEC_LICENSE = spec.license;
export const COST_AND_USAGE_COLUMNS = spec.columns as FocusColumn[];
export const COLUMN_BY_ID: ReadonlyMap<string, FocusColumn> = new Map(
  COST_AND_USAGE_COLUMNS.map((c) => [c.id, c]),
);

export type DatasetId = 'cost-and-usage' | 'contract-commitment' | 'sku-price' | 'invoice-detail' | 'billing-period';

export interface FocusDataset {
  id: DatasetId;
  name: string;
  source: string;
  columns: FocusColumn[];
  byId: ReadonlyMap<string, FocusColumn>;
}

const dataset = (id: DatasetId, name: string, source: string, columns: FocusColumn[]): FocusDataset => ({
  id, name, source, columns, byId: new Map(columns.map((c) => [c.id, c])),
});

export const DATASETS: Record<DatasetId, FocusDataset> = {
  'cost-and-usage': dataset('cost-and-usage', 'Cost and Usage', spec.source, COST_AND_USAGE_COLUMNS),
  'contract-commitment': dataset('contract-commitment', 'Contract Commitment', ccSpec.source, ccSpec.columns as FocusColumn[]),
  'sku-price': dataset('sku-price', 'SKU Price', skuSpec.source, skuSpec.columns as FocusColumn[]),
  'invoice-detail': dataset('invoice-detail', 'Invoice Detail', invSpec.source, invSpec.columns as FocusColumn[]),
  'billing-period': dataset('billing-period', 'Billing Period', bpSpec.source, bpSpec.columns as FocusColumn[]),
};

/**
 * Which FOCUS dataset does a header row belong to? Each dataset has columns
 * no other dataset has (ContractCommitmentId, SkuPriceId + UnitPrice,
 * InvoiceIssueStatus, BillingPeriodStatus, EffectiveCost); otherwise the
 * dataset with the most Mandatory columns wins. Invoice Detail shares
 * BilledCost with Cost and Usage, so it is told apart by InvoiceIssueStatus
 * and the absence of EffectiveCost.
 */
export function detectDataset(header: string[]): DatasetId {
  const names = new Set(header.map((h) => h.trim()));
  if (names.has('ContractCommitmentId') && !names.has('BilledCost')) return 'contract-commitment';
  if (names.has('UnitPrice') && names.has('SkuPriceId') && !names.has('BilledCost')) return 'sku-price';
  if (names.has('BillingPeriodStatus') && !names.has('BilledCost')) return 'billing-period';
  if ((names.has('InvoiceIssueStatus') || names.has('PaymentTerms')) && !names.has('EffectiveCost')) return 'invoice-detail';
  if (names.has('BilledCost') || names.has('EffectiveCost')) return 'cost-and-usage';
  let best: DatasetId = 'cost-and-usage';
  let bestScore = -1;
  for (const d of Object.values(DATASETS)) {
    const score = d.columns.filter((c) => c.featureLevel === 'Mandatory' && names.has(c.id)).length / Math.max(1, d.columns.filter((c) => c.featureLevel === 'Mandatory').length);
    if (score > bestScore) [best, bestScore] = [d.id, score];
  }
  return best;
}

/** Custom (provider-specific) columns MUST start with "x_" in FOCUS. */
export const isCustomColumn = (name: string) => name.startsWith('x_');

/** The four FOCUS cost metrics, from "price list" to "what you pay". */
export const COST_METRICS = ['ListCost', 'ContractedCost', 'EffectiveCost', 'BilledCost'] as const;
export type CostMetric = (typeof COST_METRICS)[number];
