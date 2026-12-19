/**
 * FOCUS 1.5 SKU Price dataset (a preview dataset in 1.5): the provider's price
 * list, and a check of the unit prices in a Cost and Usage file against it.
 *
 * A SKU Price record is unique on ServiceProviderName, SkuPriceId, ContractId,
 * SkuPriceEffectiveStart, PricingCurrency and UnitPriceType (FOCUS 1.5
 * appendix "Examples: SKU Price", "Reading a SKU Price Record"). A negotiated
 * rate is compared with the List record of the same SkuPriceId, currency,
 * unit and quantity tier. A price applies from SkuPriceEffectiveStart
 * (inclusive) to SkuPriceEffectiveEnd (exclusive); an empty start or end is
 * open-ended.
 */
import { CsvParser } from './csv';
import { DATASETS } from './spec';
import { checkHeader, RowValidator, parseNumber, type HeaderReport, type RowIssue } from './validate';

export interface SkuPrice {
  /** 1-based data row number in the file. */
  row: number;
  serviceProvider: string;
  skuId: string;
  skuPriceId: string;
  /** Empty for a public price. */
  contractId: string;
  description: string;
  chargeCategory: string;
  commitmentDiscountCategory: string;
  pricingServiceName: string;
  pricingRegionId: string;
  pricingCurrency: string;
  pricingCurrencyCategory: string;
  pricingUnit: string;
  purchaseDurationType: string;
  purchasePaymentModel: string;
  unitPrice: number | null;
  /** List | Base | Contracted, or a provider-specific value. */
  unitPriceType: string;
  tierMin: number | null;
  tierMax: number | null;
  effectiveStart: string;
  effectiveEnd: string;
}

export interface SkuPriceReport {
  dataset: 'sku-price';
  focusVersion: string;
  rowCount: number;
  header: HeaderReport;
  issues: RowIssue[];
  conforms: boolean;
  prices: SkuPrice[];
  skuCount: number;
  providers: string[];
  currencies: string[];
  byUnitPriceType: Record<string, number>;
}

const num = (v: string) => {
  const n = parseNumber(v);
  return n === null || Number.isNaN(n) ? null : n;
};
const time = (s: string) => (s ? Date.parse(s.length === 10 ? `${s}T00:00:00Z` : s) : NaN);
const sortedKeys = (s: Set<string>) => [...s].filter(Boolean).sort();

/** The six columns that identify one SKU Price record. */
const keyOf = (p: SkuPrice) => [p.serviceProvider, p.skuPriceId, p.contractId, p.effectiveStart, p.pricingCurrency, p.unitPriceType].join('\u0000');

export class SkuPriceAnalyser {
  private parser = new CsvParser((r) => this.addRecord(r));
  private header: string[] | null = null;
  private headerReport: HeaderReport | null = null;
  private validator: RowValidator | null = null;
  private idx: Record<string, number> = {};
  private rows = 0;
  private prices: SkuPrice[] = [];

  feed(chunk: string) {
    this.parser.feed(chunk);
  }

  addRecord(r: string[]) {
    const ds = DATASETS['sku-price'];
    if (!this.header) {
      this.header = r;
      this.headerReport = checkHeader(r, ds);
      this.validator = new RowValidator(r, ds);
      r.forEach((h, i) => (this.idx[h.trim()] = i));
      return;
    }
    this.rows++;
    if (r.length !== this.header.length) this.validator!.wrongWidth(this.rows, r.length, this.header.length);
    this.validator!.check(r, this.rows);
    const g = (c: string) => {
      const i = this.idx[c];
      return i === undefined ? '' : (r[i] ?? '');
    };
    this.prices.push({
      row: this.rows,
      serviceProvider: g('ServiceProviderName'),
      skuId: g('SkuId'),
      skuPriceId: g('SkuPriceId'),
      contractId: g('ContractId'),
      description: g('SkuPriceDescription'),
      chargeCategory: g('ChargeCategory'),
      commitmentDiscountCategory: g('CommitmentDiscountCategory'),
      pricingServiceName: g('PricingServiceName'),
      pricingRegionId: g('PricingRegionId'),
      pricingCurrency: g('PricingCurrency'),
      pricingCurrencyCategory: g('PricingCurrencyCategory'),
      pricingUnit: g('PricingUnit'),
      purchaseDurationType: g('PurchaseDurationType'),
      purchasePaymentModel: g('PurchasePaymentModel'),
      unitPrice: num(g('UnitPrice')),
      unitPriceType: g('UnitPriceType'),
      tierMin: num(g('QuantityTierMinimum')),
      tierMax: num(g('QuantityTierMaximum')),
      effectiveStart: g('SkuPriceEffectiveStart'),
      effectiveEnd: g('SkuPriceEffectiveEnd'),
    });
  }

  finish(): SkuPriceReport {
    this.parser.end();
    if (!this.header || !this.headerReport) throw new Error('The file is empty. A FOCUS file starts with a header row of column names.');
    const issues = [...this.validator!.result()];
    const dup = duplicateKeyIssue(this.prices);
    if (dup) issues.unshift(dup);
    const byUnitPriceType: Record<string, number> = {};
    for (const p of this.prices) byUnitPriceType[p.unitPriceType || '(blank)'] = (byUnitPriceType[p.unitPriceType || '(blank)'] ?? 0) + 1;
    return {
      dataset: 'sku-price',
      focusVersion: '1.5',
      rowCount: this.rows,
      header: this.headerReport,
      issues,
      conforms: this.headerReport.missing.Mandatory.length === 0 && !issues.some((i) => i.severity === 'error'),
      prices: this.prices,
      skuCount: new Set(this.prices.map((p) => `${p.serviceProvider}\u0000${p.skuId}`)).size,
      providers: sortedKeys(new Set(this.prices.map((p) => p.serviceProvider))),
      currencies: sortedKeys(new Set(this.prices.map((p) => p.pricingCurrency))),
      byUnitPriceType,
    };
  }
}

function duplicateKeyIssue(prices: SkuPrice[]): RowIssue | null {
  const seen = new Map<string, number>();
  const examples: RowIssue['examples'] = [];
  let count = 0;
  for (const p of prices) {
    const k = keyOf(p);
    const first = seen.get(k);
    if (first === undefined) {
      seen.set(k, p.row);
      continue;
    }
    count++;
    if (examples.length < 5) examples.push({ row: p.row, value: `same price as row ${first}: ${p.skuPriceId}` });
  }
  if (!count) return null;
  return {
    rule: 'unique-key',
    column: '(row)',
    severity: 'error',
    message: 'Each price must be unique on ServiceProviderName, SkuPriceId, ContractId, SkuPriceEffectiveStart, PricingCurrency and UnitPriceType.',
    count,
    examples,
  };
}

export function analyseSkuPriceCsv(text: string): SkuPriceReport {
  const a = new SkuPriceAnalyser();
  a.feed(text);
  return a.finish();
}

/* ------------------------------------------------------------ effectivity -- */

/** Is the price in effect at time t (ms)? Start inclusive, end exclusive, empty = open. */
export function isEffective(p: SkuPrice, t: number): boolean {
  const s = p.effectiveStart ? time(p.effectiveStart) : -Infinity;
  const e = p.effectiveEnd ? time(p.effectiveEnd) : Infinity;
  return s <= t && t < e;
}

const sameOffer = (a: SkuPrice, b: SkuPrice) =>
  a.serviceProvider === b.serviceProvider && a.skuPriceId === b.skuPriceId && a.pricingCurrency === b.pricingCurrency &&
  a.pricingUnit === b.pricingUnit && a.tierMin === b.tierMin && a.tierMax === b.tierMax;

export interface NegotiatedRate {
  price: SkuPrice;
  listUnitPrice: number;
  /** 1 − contracted ÷ list. */
  discount: number;
}

/** Contracted prices in effect at asOf, each with the public List price of the same offer. */
export function negotiatedRates(prices: SkuPrice[], asOf: string): NegotiatedRate[] {
  const t = time(asOf);
  const now = prices.filter((p) => p.unitPrice !== null && isEffective(p, t));
  const out: NegotiatedRate[] = [];
  for (const p of now) {
    if (p.unitPriceType !== 'Contracted') continue;
    const lists = now.filter((l) => l.unitPriceType === 'List' && !l.contractId && sameOffer(l, p));
    const listPrices = new Set(lists.map((l) => l.unitPrice));
    if (listPrices.size !== 1) continue;
    const list = lists[0]!.unitPrice!;
    if (list <= 0) continue;
    out.push({ price: p, listUnitPrice: list, discount: 1 - p.unitPrice! / list });
  }
  return out.sort((a, b) => b.discount - a.discount);
}

export interface PriceChange {
  price: SkuPrice;
  /** When the change takes effect. */
  date: string;
  from: number | null;
  /** null when the price is withdrawn with no successor. */
  to: number | null;
  kind: 'change' | 'withdrawn';
  upcoming: boolean;
}

/**
 * Price changes found by lining up the records of one offer (same provider,
 * SkuPriceId, ContractId, currency, unit, price type and tier) by start date.
 */
export function priceChanges(prices: SkuPrice[], asOf: string): PriceChange[] {
  const t = time(asOf);
  const groups = new Map<string, SkuPrice[]>();
  for (const p of prices) {
    const k = [p.serviceProvider, p.skuPriceId, p.contractId, p.pricingCurrency, p.pricingUnit, p.unitPriceType, p.tierMin, p.tierMax].join('\u0000');
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(p);
  }
  const start = (p: SkuPrice) => (p.effectiveStart ? time(p.effectiveStart) : -Infinity);
  const out: PriceChange[] = [];
  for (const g of groups.values()) {
    g.sort((a, b) => start(a) - start(b));
    g.forEach((p, i) => {
      const next = g[i + 1];
      if (next && next.effectiveStart && next.unitPrice !== p.unitPrice)
        out.push({ price: next, date: next.effectiveStart, from: p.unitPrice, to: next.unitPrice, kind: 'change', upcoming: time(next.effectiveStart) > t });
      if (!next && p.effectiveEnd)
        out.push({ price: p, date: p.effectiveEnd, from: p.unitPrice, to: null, kind: 'withdrawn', upcoming: time(p.effectiveEnd) > t });
    });
  }
  const rank = (p: SkuPrice) => ['List', 'Base', 'Contracted'].indexOf(p.unitPriceType) >>> 0;
  return out.sort((a, b) => time(a.date) - time(b.date) || a.price.skuPriceId.localeCompare(b.price.skuPriceId) || rank(a.price) - rank(b.price));
}

/* ------------------------------------------------------------ price check -- */

/** Unit prices charged in a Cost and Usage file, grouped (see FocusAggregator). */
export interface PriceObservation {
  skuPriceId: string;
  currency: string;
  unit: string;
  chargePeriodStart: string;
  listUnitPrice: number | null;
  contractedUnitPrice: number | null;
  pricingQuantity: number;
  rows: number;
}

export interface PriceMismatch {
  skuPriceId: string;
  description: string;
  type: 'List' | 'Contracted';
  currency: string;
  unit: string;
  charged: number;
  expected: number;
  /** First and last ChargePeriodStart with this mismatch. */
  from: string;
  to: string;
  quantity: number;
  rows: number;
  /** (charged − expected) × quantity: positive means charged more than the price list. */
  difference: number;
}

export interface PriceCheck {
  /** Usage rows with a SkuPriceId. */
  rows: number;
  /** Rows where at least one unit price could be compared. */
  comparedRows: number;
  /** Compared rows where every compared price matched. */
  matchedRows: number;
  mismatches: PriceMismatch[];
  /** SkuPriceIds charged that the price list does not contain at all. */
  notInPriceList: string[];
  /** Rows whose price list entry exists but has no single price for that currency, unit and date. */
  notComparableRows: number;
  /** Net difference by currency, counting the contracted price where compared, else the list price. */
  differenceByCurrency: Record<string, number>;
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 + 1e-6 * Math.abs(b);

/** Compare the unit prices charged in Cost and Usage with the SKU Price list in effect at ChargePeriodStart. */
export function checkCharges(prices: SkuPrice[], observations: PriceObservation[]): PriceCheck {
  const byId = new Map<string, SkuPrice[]>();
  for (const p of prices) if (p.unitPrice !== null) (byId.get(p.skuPriceId) ?? byId.set(p.skuPriceId, []).get(p.skuPriceId)!).push(p);
  const result: PriceCheck = { rows: 0, comparedRows: 0, matchedRows: 0, mismatches: [], notInPriceList: [], notComparableRows: 0, differenceByCurrency: {} };
  const missing = new Set<string>();
  const mism = new Map<string, PriceMismatch>();

  for (const o of observations) {
    result.rows += o.rows;
    const all = byId.get(o.skuPriceId);
    if (!all) {
      missing.add(o.skuPriceId);
      continue;
    }
    const t = time(o.chargePeriodStart);
    const here = all.filter((p) => p.pricingCurrency === o.currency && p.pricingUnit === o.unit && (Number.isNaN(t) ? false : isEffective(p, t)));
    let compared = false;
    let ok = true;
    let diff: number | null = null;
    for (const type of ['List', 'Contracted'] as const) {
      const charged = type === 'List' ? o.listUnitPrice : o.contractedUnitPrice;
      if (charged === null) continue;
      const cands = here.filter((p) => p.unitPriceType === type && (type === 'Contracted' || !p.contractId));
      const distinct = [...new Set(cands.map((p) => p.unitPrice!))];
      if (distinct.length !== 1) continue;
      compared = true;
      const expected = distinct[0]!;
      if (close(charged, expected)) {
        if (type === 'Contracted' || diff === null) diff = 0;
        continue;
      }
      ok = false;
      const d = (charged - expected) * o.pricingQuantity;
      if (type === 'Contracted' || diff === null) diff = d;
      const k = [o.skuPriceId, type, o.currency, o.unit, charged, expected].join('\u0000');
      const m = mism.get(k);
      if (m) {
        m.quantity += o.pricingQuantity;
        m.rows += o.rows;
        m.difference += d;
        if (o.chargePeriodStart < m.from) m.from = o.chargePeriodStart;
        if (o.chargePeriodStart > m.to) m.to = o.chargePeriodStart;
      } else {
        mism.set(k, {
          skuPriceId: o.skuPriceId, description: cands[0]!.description, type, currency: o.currency, unit: o.unit, charged, expected,
          from: o.chargePeriodStart, to: o.chargePeriodStart, quantity: o.pricingQuantity, rows: o.rows, difference: d,
        });
      }
    }
    if (!compared) {
      result.notComparableRows += o.rows;
      continue;
    }
    result.comparedRows += o.rows;
    if (ok) result.matchedRows += o.rows;
    if (diff) result.differenceByCurrency[o.currency] = (result.differenceByCurrency[o.currency] ?? 0) + diff;
  }
  result.notInPriceList = [...missing].sort();
  result.mismatches = [...mism.values()].sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
  return result;
}
