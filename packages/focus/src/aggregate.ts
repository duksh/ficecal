/**
 * Streaming aggregation of FOCUS 1.5 Cost and Usage rows.
 * Amounts are kept separate per BillingCurrency: adding USD to EUR is wrong.
 */
import type { UsageInvoiceTotal } from './invoices';
import type { UsagePeriodTotal } from './billingPeriods';
import { parseNumber } from './validate';
import { addContractApplied, type AppliedTotals } from './contracts';
import type { PriceObservation } from './skuPrices';

/** Most distinct (SkuPriceId, currency, unit, period, prices) groups kept for the price check. */
const MAX_PRICE_OBSERVATIONS = 50_000;

export interface Money4 {
  ListCost: number;
  ContractedCost: number;
  EffectiveCost: number;
  BilledCost: number;
}

export interface TokenRowLite {
  EffectiveCost: number;
  ChargeCategory: string;
  ServiceCategory: string;
  ConsumedQuantity: number | null;
  ConsumedUnit: string | null;
  SkuPriceDetails: {
    ModelId?: string;
    ModelDeveloper?: string;
    TokenDirection?: 'Input' | 'Output';
    TokenCacheAction?: 'Read' | 'Write' | 'Uncached' | 'Other';
  } | null;
}

export interface CurrencySummary {
  currency: string;
  rows: number;
  /** Plain sums over every row (spend view). */
  totals: { EffectiveCost: number; BilledCost: number };
  /**
   * List → Contracted → Effective on Usage rows only, as in the FOCUS 1.5
   * "Cost Comparison" supported feature (List vs Contracted = negotiated
   * discount; Contracted vs Effective = commitment discount; List vs
   * Effective = total savings). Usage rows only, because FOCUS spreads
   * commitment purchases into the EffectiveCost of the usage they cover, so
   * adding the Purchase rows too would count a commitment twice. Unused
   * commitment rows are Usage rows with ListCost 0, so waste lowers savings.
   * Correction rows (ChargeClass = "Correction") are left out.
   */
  comparison: Money4;
  correctionRows: number;
  byChargeCategory: Record<string, { EffectiveCost: number; BilledCost: number }>;
  byServiceCategory: Record<string, number>;
  byService: Record<string, number>;
  byPricingCategory: Record<string, number>;
  byMonth: Record<string, { EffectiveCost: number; BilledCost: number }>;
  commitment: { usedEffectiveCost: number; unusedEffectiveCost: number };
}

const zero4 = (): Money4 => ({ ListCost: 0, ContractedCost: 0, EffectiveCost: 0, BilledCost: 0 });
const num = (v: string | undefined) => {
  const n = parseNumber(v ?? '');
  return n === null || Number.isNaN(n) ? 0 : n;
};
const bump = (o: Record<string, number>, k: string, v: number) => (o[k] = (o[k] ?? 0) + v);

export class FocusAggregator {
  private byCurrency = new Map<string, CurrencySummary>();
  readonly tokenRows: TokenRowLite[] = [];
  /** ContractApplied totals per ContractCommitmentId (FOCUS 1.5). */
  readonly contractApplied: Record<string, AppliedTotals> = {};
  /** Latest ChargePeriodEnd seen: how far the usage data runs. */
  lastChargePeriodEnd: string | null = null;
  /** BilledCost per invoice issuer, InvoiceId and currency (InvoiceId '' = not yet invoiced). */
  readonly billedByInvoice: Record<string, UsageInvoiceTotal> = {};
  /** BilledCost per invoice issuer, billing period and currency. */
  readonly billedByPeriod: Record<string, UsagePeriodTotal> = {};
  priceObservationsTruncated = false;
  private prices = new Map<string, PriceObservation>();
  private idx: Record<string, number> = {};

  constructor(header: string[]) {
    header.forEach((h, i) => (this.idx[h.trim()] = i));
  }

  private get(row: string[], col: string): string | undefined {
    const i = this.idx[col];
    return i === undefined ? undefined : row[i];
  }

  add(row: string[]): void {
    const g = (c: string) => this.get(row, c) ?? '';
    const currency = g('BillingCurrency') || '(none)';
    let s = this.byCurrency.get(currency);
    if (!s) {
      s = {
        currency, rows: 0, totals: { EffectiveCost: 0, BilledCost: 0 }, comparison: zero4(), correctionRows: 0,
        byChargeCategory: {}, byServiceCategory: {}, byService: {}, byPricingCategory: {}, byMonth: {},
        commitment: { usedEffectiveCost: 0, unusedEffectiveCost: 0 },
      };
      this.byCurrency.set(currency, s);
    }
    const eff = num(g('EffectiveCost'));
    const billed = num(g('BilledCost'));
    const category = g('ChargeCategory') || '(blank)';
    s.rows++;
    s.totals.EffectiveCost += eff;
    s.totals.BilledCost += billed;

    if (g('ChargeClass') === 'Correction') s.correctionRows++;
    else if (category === 'Usage') {
      s.comparison.ListCost += num(g('ListCost'));
      s.comparison.ContractedCost += num(g('ContractedCost'));
      s.comparison.EffectiveCost += eff;
      s.comparison.BilledCost += billed;
    }

    const cc = (s.byChargeCategory[category] ??= { EffectiveCost: 0, BilledCost: 0 });
    cc.EffectiveCost += eff;
    cc.BilledCost += billed;
    bump(s.byServiceCategory, g('ServiceCategory') || '(blank)', eff);
    bump(s.byService, g('ServiceName') || '(blank)', eff);
    if (this.idx.PricingCategory !== undefined) bump(s.byPricingCategory, g('PricingCategory') || '(not set)', eff);
    const month = g('BillingPeriodStart').slice(0, 7) || '(blank)';
    const m = (s.byMonth[month] ??= { EffectiveCost: 0, BilledCost: 0 });
    m.EffectiveCost += eff;
    m.BilledCost += billed;
    const issuer = g('InvoiceIssuerName');
    const invoiceId = g('InvoiceId');
    const ik = `${issuer}\u0000${invoiceId}\u0000${currency}`;
    const it = (this.billedByInvoice[ik] ??= { issuer, invoiceId, currency, billed: 0, rows: 0 });
    it.billed += billed;
    it.rows++;
    const periodStart = g('BillingPeriodStart');
    const pk = `${issuer}\u0000${periodStart}\u0000${currency}`;
    const pt = (this.billedByPeriod[pk] ??= { issuer, periodStart, periodEnd: g('BillingPeriodEnd'), currency, billed: 0, rows: 0 });
    pt.billed += billed;
    pt.rows++;
    if (this.idx.ContractApplied !== undefined) addContractApplied(this.contractApplied, g('ContractApplied'), currency);
    const cpe = g('ChargePeriodEnd');
    if (cpe && (this.lastChargePeriodEnd === null || cpe > this.lastChargePeriodEnd)) this.lastChargePeriodEnd = cpe;
    if (category === 'Usage' && g('ChargeClass') !== 'Correction') this.observePrice(g, currency);
    const cds = g('CommitmentDiscountStatus');
    if (cds === 'Used') s.commitment.usedEffectiveCost += eff;
    if (cds === 'Unused') s.commitment.unusedEffectiveCost += eff;

    if (g('ServiceCategory') === 'AI and Machine Learning' && category === 'Usage') {
      let details: TokenRowLite['SkuPriceDetails'] = null;
      try {
        const raw = g('SkuPriceDetails');
        details = raw ? JSON.parse(raw) : null;
      } catch {
        /* reported by the validator */
      }
      const q = parseNumber(g('ConsumedQuantity'));
      this.tokenRows.push({
        EffectiveCost: eff, ChargeCategory: category, ServiceCategory: 'AI and Machine Learning',
        ConsumedQuantity: q === null || Number.isNaN(q) ? null : q,
        ConsumedUnit: g('ConsumedUnit') || null,
        SkuPriceDetails: details,
      });
    }
  }

  /**
   * Record the unit prices charged on a Usage row. Prices are compared in the
   * pricing currency when the row gives one (PricingCurrency and the
   * PricingCurrency… unit prices), otherwise in the billing currency.
   */
  private observePrice(g: (c: string) => string, billingCurrency: string) {
    const id = g('SkuPriceId');
    if (!id) return;
    const numOrNull = (v: string) => {
      const n = parseNumber(v);
      return n === null || Number.isNaN(n) ? null : n;
    };
    const pc = g('PricingCurrency');
    const inPricing = pc !== '' && pc !== billingCurrency && g('PricingCurrencyListUnitPrice') + g('PricingCurrencyContractedUnitPrice') !== '';
    const list = numOrNull(inPricing ? g('PricingCurrencyListUnitPrice') : g('ListUnitPrice'));
    const contracted = numOrNull(inPricing ? g('PricingCurrencyContractedUnitPrice') : g('ContractedUnitPrice'));
    if (list === null && contracted === null) return;
    const o: Omit<PriceObservation, 'pricingQuantity' | 'rows'> = {
      skuPriceId: id, currency: inPricing ? pc : billingCurrency, unit: g('PricingUnit'), chargePeriodStart: g('ChargePeriodStart'),
      listUnitPrice: list, contractedUnitPrice: contracted,
    };
    const k = [o.skuPriceId, o.currency, o.unit, o.chargePeriodStart, list, contracted].join('\u0000');
    let x = this.prices.get(k);
    if (!x) {
      if (this.prices.size >= MAX_PRICE_OBSERVATIONS) {
        this.priceObservationsTruncated = true;
        return;
      }
      this.prices.set(k, (x = { ...o, pricingQuantity: 0, rows: 0 }));
    }
    x.rows++;
    x.pricingQuantity += numOrNull(g('PricingQuantity')) ?? 0;
  }

  priceObservations(): PriceObservation[] {
    return [...this.prices.values()];
  }

  summaries(): CurrencySummary[] {
    return [...this.byCurrency.values()].sort((a, b) => Math.abs(b.totals.EffectiveCost) - Math.abs(a.totals.EffectiveCost));
  }
}

/**
 * Savings from the comparison metrics. totalRate is the Effective Savings
 * Rate (ESR) used by FinOps practitioners: (List − Effective) ÷ List.
 */
export function savings(c: Money4) {
  const rate = (part: number) => (c.ListCost > 0 ? part / c.ListCost : null);
  const negotiated = c.ListCost - c.ContractedCost;
  const commitment = c.ContractedCost - c.EffectiveCost;
  const total = c.ListCost - c.EffectiveCost;
  return {
    negotiated, commitment, total,
    negotiatedRate: rate(negotiated), commitmentRate: rate(commitment), totalRate: rate(total),
  };
}

export function topN(o: Record<string, number>, n: number): { name: string; value: number }[] {
  const all = Object.entries(o).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  if (all.length <= n) return all;
  const rest = all.slice(n - 1).reduce((s, x) => s + x.value, 0);
  return [...all.slice(0, n - 1), { name: `Other (${all.length - n + 1})`, value: rest }];
}
