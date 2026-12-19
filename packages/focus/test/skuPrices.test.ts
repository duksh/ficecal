import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyseFocusAnyCsv, checkCharges, isEffective, negotiatedRates, priceChanges, detectDataset, parseCsv,
  type FocusAnyReport, type FocusReport, type PriceObservation, type SkuPrice, type SkuPriceReport,
} from '../src';

const FIX = fileURLToPath(new URL('./fixtures/focus-spec-v1.5', import.meta.url));
const SAMPLES = fileURLToPath(new URL('../../../apps/web/public/samples', import.meta.url));
const load = (dir: string, f: string) => readFileSync(join(dir, f), 'utf8');

function sp(r: FocusAnyReport): SkuPriceReport {
  if (r.dataset !== 'sku-price') throw new Error(`expected SKU Price, got ${r.dataset}`);
  return r;
}
function cu(r: FocusAnyReport): FocusReport {
  if (r.dataset !== 'cost-and-usage') throw new Error(`expected Cost and Usage, got ${r.dataset}`);
  return r;
}

const official = readdirSync(FIX).filter((f) => f.endsWith('.csv') && detectDataset(parseCsv(load(FIX, f).split('\n')[0]!)[0]!) === 'sku-price');

describe('SKU Price dataset: official FOCUS 1.5 examples', () => {
  it('finds all ten example files', () => expect(official).toHaveLength(10));

  it.each(official)('%s conforms and has unique price keys', (f) => {
    const r = sp(analyseFocusAnyCsv(load(FIX, f)));
    expect(r.header.missing.Mandatory).toEqual([]);
    expect(r.header.unknown).toEqual([]);
    expect(r.issues).toEqual([]);
    expect(r.conforms).toBe(true);
  });

  const full = sp(analyseFocusAnyCsv(load(FIX, 'aura_web_rate_card_full.csv')));

  it('reads the full rate card: 28 records across 10 SKUs', () => {
    expect(full.rowCount).toBe(28);
    expect(full.skuCount).toBe(10);
    expect(full.providers).toEqual(['Aura Web']);
    expect(full.currencies).toEqual(['Credit', 'EUR', 'USD']);
    expect(full.byUnitPriceType).toEqual({ List: 26, Contracted: 2 });
  });

  it('finds the two negotiated rates, both 15% under list (spec: "a 15 percent reduction")', () => {
    const rates = negotiatedRates(full.prices, '2026-06-01T00:00:00Z');
    expect(rates.map((r) => r.price.skuPriceId).sort()).toEqual([
      'AURAWEB-USEAST1-COMPUTE-ONDEMAND-STANDARD', 'AURAWEB-USEAST1-STORAGE-OBJECT-STANDARD-51200-512000']);
    for (const r of rates) expect(r.discount).toBeCloseTo(0.15, 9);
    // The negotiated storage tier is compared with the List price of the same tier (0.022), not another tier.
    expect(rates.find((r) => r.price.pricingUnit === 'GB-Months')!.listUnitPrice).toBe(0.022);
  });

  it('applies effective dates: start inclusive, end exclusive, empty = open', () => {
    const db = full.prices.filter((p) => p.skuPriceId === 'AURAWEB-USEAST1-DATABASE-ONDEMAND');
    const at = (iso: string) => db.filter((p) => isEffective(p, Date.parse(iso))).map((p) => p.unitPrice);
    expect(at('2025-12-31T23:00:00Z')).toEqual([0.5]);
    expect(at('2026-01-01T00:00:00Z')).toEqual([0.25]); // promotional quarter
    expect(at('2026-04-01T00:00:00Z')).toEqual([0.5]);
  });

  it('lines up price changes, promotions and withdrawals', () => {
    const ch = priceChanges(full.prices, '2026-12-19T00:00:00Z');
    const of = (id: string) => ch.filter((c) => c.price.skuPriceId === id).map((c) => [c.date.slice(0, 10), c.from, c.to, c.kind, c.upcoming]);
    expect(of('AURAWEB-USEAST1-COMPUTE-ONDEMAND-BURST')).toEqual([['2027-01-01', 0.096, 0.088, 'change', true]]);
    expect(of('AURAWEB-USEAST1-DATABASE-ONDEMAND')).toEqual([['2026-01-01', 0.5, 0.25, 'change', false], ['2026-04-01', 0.25, 0.5, 'change', false]]);
    expect(of('AURAWEB-USEAST1-STORAGE-OBJECT-LEGACY')).toEqual([['2026-04-01', 0.03, 0.028, 'change', false], ['2026-10-01', 0.028, null, 'withdrawn', false]]);
    // The superseded standard VM rate (0.40 until 2026-01-01) is a change to 0.384; the EUR and contracted rates are separate offers.
    expect(of('AURAWEB-USEAST1-COMPUTE-ONDEMAND-STANDARD')).toEqual([['2026-01-01', 0.4, 0.384, 'change', false]]);
  });

  it('flags two records with the same six-column key', () => {
    const [head, first, ...rest] = load(FIX, 'sku_price_standard_and_negotiated.csv').trim().split('\n');
    const r = sp(analyseFocusAnyCsv([head, first, first, ...rest].join('\n')));
    expect(r.conforms).toBe(false);
    expect(r.issues[0]).toMatchObject({ rule: 'unique-key', count: 1 });
    expect(r.issues[0]!.examples[0]!.value).toMatch(/same price as row 1/);
  });

  it('flags a missing UnitPrice', () => {
    const text = load(FIX, 'sku_price_standard_and_negotiated.csv').replace(',0.384000,', ',,');
    const r = sp(analyseFocusAnyCsv(text));
    expect(r.issues.find((i) => i.column === 'UnitPrice')?.rule).toBe('not-null');
  });
});

/* -------------------------------------------------------- price check -- */

const price = (o: Partial<SkuPrice>): SkuPrice => ({
  row: 1, serviceProvider: 'P', skuId: 'S', skuPriceId: 'S-1', contractId: '', description: 'thing', chargeCategory: 'Usage',
  commitmentDiscountCategory: '', pricingServiceName: '', pricingRegionId: '', pricingCurrency: 'USD', pricingCurrencyCategory: 'Payable',
  pricingUnit: 'Hours', purchaseDurationType: '', purchasePaymentModel: '', unitPrice: 1, unitPriceType: 'List', tierMin: 0, tierMax: null,
  effectiveStart: '', effectiveEnd: '', ...o,
});
const obs = (o: Partial<PriceObservation>): PriceObservation => ({
  skuPriceId: 'S-1', currency: 'USD', unit: 'Hours', chargePeriodStart: '2026-01-01T00:00:00Z', listUnitPrice: 1, contractedUnitPrice: null,
  pricingQuantity: 10, rows: 1, ...o,
});

describe('price check against Cost and Usage', () => {
  it('matches, mismatches and missing prices', () => {
    const prices = [price({}), price({ contractId: 'C', unitPriceType: 'Contracted', unitPrice: 0.8 })];
    const r = checkCharges(prices, [
      obs({ contractedUnitPrice: 0.8 }),
      obs({ listUnitPrice: 1, contractedUnitPrice: 0.9, pricingQuantity: 100, rows: 3 }),
      obs({ skuPriceId: 'GONE' }),
    ]);
    expect(r.rows).toBe(5);
    expect(r.comparedRows).toBe(4);
    expect(r.matchedRows).toBe(1);
    expect(r.notInPriceList).toEqual(['GONE']);
    expect(r.mismatches).toHaveLength(1);
    expect(r.mismatches[0]).toMatchObject({ type: 'Contracted', charged: 0.9, expected: 0.8, quantity: 100, rows: 3 });
    expect(r.mismatches[0]!.difference).toBeCloseTo(10, 9);
    expect(r.differenceByCurrency.USD).toBeCloseTo(10, 9);
  });

  it('uses the price in effect on ChargePeriodStart, in the same currency and unit', () => {
    const prices = [price({ unitPrice: 1, effectiveEnd: '2026-02-01T00:00:00Z' }), price({ unitPrice: 0.9, effectiveStart: '2026-02-01T00:00:00Z' }), price({ unitPrice: 0.95, pricingCurrency: 'EUR' })];
    const r = checkCharges(prices, [obs({ listUnitPrice: 1 }), obs({ listUnitPrice: 1, chargePeriodStart: '2026-02-01T00:00:00Z' }), obs({ currency: 'EUR', listUnitPrice: 0.95 })]);
    expect(r.matchedRows).toBe(2);
    expect(r.mismatches).toHaveLength(1);
    expect(r.mismatches[0]).toMatchObject({ charged: 1, expected: 0.9, from: '2026-02-01T00:00:00Z' });
  });

  it('does not compare when several prices could apply (e.g. tiers sharing a SkuPriceId)', () => {
    const prices = [price({ unitPrice: 1, tierMax: 100 }), price({ unitPrice: 0.8, tierMin: 100 })];
    const r = checkCharges(prices, [obs({ listUnitPrice: 0.8 })]);
    expect(r.comparedRows).toBe(0);
    expect(r.notComparableRows).toBe(1);
    expect(r.mismatches).toEqual([]);
  });

  it('treats tiny rounding differences as a match', () => {
    const r = checkCharges([price({ unitPrice: 0.0765 })], [obs({ listUnitPrice: 0.07650000001 })]);
    expect(r.matchedRows).toBe(1);
  });
});

describe('app sample files', () => {
  const usage = cu(analyseFocusAnyCsv(load(SAMPLES, 'focus-1.5-sample.csv')));
  const list = sp(analyseFocusAnyCsv(load(SAMPLES, 'focus-1.5-sku-price-sample.csv')));

  it('the SKU Price sample conforms', () => {
    expect(list.conforms).toBe(true);
    expect(list.issues).toEqual([]);
    expect(list.currencies).toEqual(['EUR', 'USD']);
  });

  it('the usage sample records the unit prices it charged', () => {
    expect(usage.priceObservationsTruncated).toBe(false);
    // 13 Usage rows with a SkuPriceId per month (one is the unused commitment); the two VM rows share a price, so 12 groups a month.
    expect(usage.priceObservations.reduce((s, o) => s + o.rows, 0)).toBe(26);
    expect(usage.priceObservations).toHaveLength(24);
  });

  it('finds the egress price cut that November was not charged at', () => {
    const r = checkCharges(list.prices, usage.priceObservations);
    expect(r.notInPriceList).toEqual(['k8s-mgmt-std']);
    expect(r.rows).toBe(26);
    expect(r.comparedRows).toBe(24);
    expect(r.matchedRows).toBe(23);
    expect(r.mismatches.map((m) => [m.skuPriceId, m.type, m.charged, m.expected, m.from.slice(0, 10)])).toEqual([
      ['egress-std', 'List', 0.085, 0.08, '2025-11-01'],
      ['egress-std', 'Contracted', 0.0765, 0.072, '2025-11-01'],
    ]);
    // Counted once, at the contracted price: 3,680 GB × (0.0765 − 0.072).
    expect(r.differenceByCurrency.USD).toBeCloseTo(3680 * 0.0045, 6);
  });

  it('shows the announced token price cut as upcoming at the end of the usage data', () => {
    const ch = priceChanges(list.prices, usage.lastChargePeriodEnd!).filter((c) => c.upcoming);
    expect(ch.map((c) => [c.price.skuPriceId, c.price.unitPriceType, c.from, c.to])).toEqual([
      ['solora-pro-output-uncached-std', 'List', 15, 12],
      ['solora-pro-output-uncached-std', 'Contracted', 13.5, 10.8],
    ]);
    const rates = negotiatedRates(list.prices, usage.lastChargePeriodEnd!);
    expect(rates).toHaveLength(10); // every SKU in the sample list except k8s-mgmt
    for (const r of rates) expect(r.discount).toBeCloseTo(0.1, 9);
  });
});
