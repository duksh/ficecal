import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyseFocusCsv, analyseFocusBlob, checkHeader, COST_AND_USAGE_COLUMNS, savings, detectDataset, parseCsv } from '../src';

const FIX = fileURLToPath(new URL('./fixtures/focus-spec-v1.5', import.meta.url));
const load = (f: string) => readFileSync(join(FIX, f), 'utf8');
const datasetOf = (path: string) => detectDataset(parseCsv(readFileSync(path, 'utf8').split('\n')[0]!)[0]!);

describe('FOCUS 1.5 column catalogue', () => {
  it('has the 69 Cost and Usage columns, 21 of them Mandatory', () => {
    expect(COST_AND_USAGE_COLUMNS).toHaveLength(69);
    expect(COST_AND_USAGE_COLUMNS.filter((c) => c.featureLevel === 'Mandatory')).toHaveLength(21);
    const cc = COST_AND_USAGE_COLUMNS.find((c) => c.id === 'ChargeCategory')!;
    expect(cc.allowedValues).toEqual(['Usage', 'Purchase', 'Tax', 'Credit', 'Adjustment']);
  });
});

describe('header check', () => {
  it('flags missing mandatory, old names, wrong case and custom columns', () => {
    const h = checkHeader(['BilledCost', 'ProviderName', 'effectivecost', 'x_Team', 'Foo', 'BilledCost']);
    expect(h.missing.Mandatory).toContain('EffectiveCost');
    expect(h.present.Mandatory).toEqual(['BilledCost']);
    expect(h.custom).toEqual(['x_Team']);
    expect(h.duplicates).toEqual(['BilledCost']);
    const hint = (n: string) => h.unknown.find((u) => u.name === n)?.hint ?? '';
    expect(hint('ProviderName')).toMatch(/removed in FOCUS 1.4/);
    expect(hint('effectivecost')).toMatch(/Did you mean EffectiveCost/);
    expect(hint('Foo')).toMatch(/x_/);
  });
});

describe('official FOCUS 1.5 example datasets', () => {
  // Cost and Usage examples only; the other datasets are tested in contracts.test.ts and skuPrices.test.ts.
  const files = readdirSync(FIX).filter((f) => f.endsWith('.csv') && datasetOf(join(FIX, f)) === 'cost-and-usage');

  it.each(files)('%s: reads, has all mandatory columns and passes row checks', (f) => {
    const r = analyseFocusCsv(load(f));
    expect(r.header.missing.Mandatory).toEqual([]);
    expect(r.header.unknown).toEqual([]);
    expect(r.issues).toEqual([]);
    expect(r.conforms).toBe(true);
  });

  // Expected values computed independently (Python csv module) from the same files.
  it('prompt caching example A: totals and token metrics', () => {
    const r = analyseFocusCsv(load('ai_prompt_caching_a.csv'));
    expect(r.rowCount).toBe(4);
    expect(r.currencies[0]!.currency).toBe('USD');
    expect(r.currencies[0]!.totals.EffectiveCost).toBeCloseTo(33.9, 9);
    expect(r.tokens!.costPerMillionTokens).toBeCloseTo(2.825, 9);
    expect(r.tokens!.cacheHitRate).toBeCloseTo(0.761905, 6);
  });

  it('multi-model invoice: cost per million tokens across models', () => {
    const r = analyseFocusCsv(load('multi_model_invoice_via_csp_marketplace.csv'));
    expect(r.currencies[0]!.totals.EffectiveCost).toBeCloseTo(2037.36, 6);
    expect(r.tokens!.costPerMillionTokens).toBeCloseTo(12.920852, 5);
    expect(Object.keys(r.tokens!.costByModel).length).toBeGreaterThan(1);
  });

  it('prepayment drawdown keeps Purchase and Usage apart', () => {
    const r = analyseFocusCsv(load('drawdown_via_prepayment_ai_model_api.csv'));
    const c = r.currencies[0]!;
    expect(Object.keys(c.byChargeCategory).sort()).toEqual(['Purchase', 'Usage']);
    expect(c.totals.EffectiveCost).toBeCloseTo(50, 9);
  });

  it('streams a Blob and gets the same answer as the whole string', async () => {
    const text = load('multi_model_usage.csv');
    const a = analyseFocusCsv(text);
    const b = await analyseFocusBlob(new Blob([text]));
    expect(b).toEqual(a);
  });
});

describe('row checks and the four cost metrics', () => {
  const H = 'BilledCost,BillingCurrency,ChargeCategory,ChargeClass,ListCost,ContractedCost,EffectiveCost,BillingPeriodStart,ServiceName,ServiceCategory,CommitmentDiscountStatus';

  it('reports bad numbers, dates, values and currencies with row numbers', () => {
    const csv = [H,
      '$5,usd,Usage,,10,9,8,2025-01-01,VM,Compute,',
      '1,USD,Refund,,1,1,1,2025-01-01T00:00:00Z,VM,Compute,',
      ',USD,Usage,,1,1,1,2025-01-01T00:00:00Z,VM,Compute',
    ].join('\n');
    const r = analyseFocusCsv(csv);
    const by = (rule: string, col: string) => r.issues.find((i) => i.rule === rule && i.column === col);
    expect(by('numeric', 'BilledCost')!.examples[0]).toEqual({ row: 1, value: '$5' });
    expect(by('currency', 'BillingCurrency')!.count).toBe(1);
    expect(by('datetime', 'BillingPeriodStart')!.count).toBe(1);
    expect(by('allowed-values', 'ChargeCategory')!.examples[0]!.value).toBe('Refund');
    expect(by('not-null', 'BilledCost')!.examples[0]!.row).toBe(3);
    expect(by('row-width', '(row)')!.examples[0]!.row).toBe(3);
    expect(r.conforms).toBe(false);
  });

  it('compares List → Contracted → Effective on usage, counting each commitment once', () => {
    const csv = [H,
      // on-demand usage with a 10% negotiated discount
      '90,USD,Usage,,100,90,90,2025-01-01T00:00:00Z,VM,Compute,',
      // usage covered by a commitment: billed 0, effective 30 (amortised)
      '0,USD,Usage,,50,45,30,2025-01-01T00:00:00Z,VM,Compute,Used',
      // unused commitment
      '0,USD,Usage,,0,0,5,2025-01-01T00:00:00Z,VM,Compute,Unused',
      // the commitment purchase itself (billed, not effective)
      '35,USD,Purchase,,35,35,0,2025-01-01T00:00:00Z,VM,Compute,',
      // a correction row is left out of the comparison
      '-2,USD,Usage,Correction,-2,-2,-2,2025-01-01T00:00:00Z,VM,Compute,',
    ].join('\n');
    const c = analyseFocusCsv(csv).currencies[0]!;
    // Usage rows only: List 100+50+0, Contracted 90+45+0, Effective 90+30+5
    expect(c.comparison).toEqual({ ListCost: 150, ContractedCost: 135, EffectiveCost: 125, BilledCost: 90 });
    expect(c.totals).toEqual({ EffectiveCost: 123, BilledCost: 123 });
    expect(c.correctionRows).toBe(1);
    expect(c.commitment).toEqual({ usedEffectiveCost: 30, unusedEffectiveCost: 5 });
    const s = savings(c.comparison);
    expect(s.negotiated).toBe(15); // 10% negotiated discount
    expect(s.commitment).toBe(10); // commitment saving net of 5 unused
    expect(s.total).toBe(25);
    expect(s.totalRate).toBeCloseTo(25 / 150, 12); // Effective Savings Rate
  });

  it('never adds different currencies together', () => {
    const csv = [H,
      '10,USD,Usage,,10,10,10,2025-01-01T00:00:00Z,A,Compute,',
      '7,EUR,Usage,,7,7,7,2025-01-01T00:00:00Z,B,Compute,',
    ].join('\n');
    const r = analyseFocusCsv(csv);
    expect(r.currencies.map((c) => [c.currency, c.totals.EffectiveCost])).toEqual([['USD', 10], ['EUR', 7]]);
  });
});

describe('synthetic sample shipped with the web app', () => {
  const text = readFileSync(fileURLToPath(new URL('../../../apps/web/public/samples/focus-1.5-sample.csv', import.meta.url)), 'utf8');
  const r = analyseFocusCsv(text);

  it('is valid FOCUS 1.5 on every check', () => {
    expect(r.conforms).toBe(true);
    expect(r.header.custom).toEqual(['x_Environment']);
  });

  it('commitment used + unused equals the two monthly fees', () => {
    const c = r.currencies[0]!.commitment;
    expect(c.usedEffectiveCost + c.unusedEffectiveCost).toBeCloseTo(800, 9);
  });
});

describe('number check', () => {
  it('accepts FOCUS numbers, rejects others, and stays fast on long input', async () => {
    const { parseNumber } = await import('../src/validate');
    for (const ok of ['0', '-1', '1.5', '.5', '2.', '1E6', '3.2e-4']) expect(Number.isNaN(parseNumber(ok))).toBe(false);
    for (const bad of ['+1', '1,000', '$5', '1e+3', '--1', '1.2.3']) expect(Number.isNaN(parseNumber(bad))).toBe(true);
    const t = Date.now();
    parseNumber('9'.repeat(100_000) + 'x');
    expect(Date.now() - t).toBeLessThan(200);
  });
});
