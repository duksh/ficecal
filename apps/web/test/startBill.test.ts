import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyseFocusAnyCsv } from '@ficecal/focus/src/analyse';
import { measureBill } from '../src/start/billCheck';
import { evaluateCloud } from '../src/start/cloudCheck';
import { fromQuery, toQuery } from '../src/start/share';

const sample = (name: string) => analyseFocusAnyCsv(readFileSync(resolve(__dirname, `../public/samples/${name}`), 'utf8'));

describe('measured mode: reading a FOCUS bill', () => {
  it('reads the synthetic sample: monthly bill, commitment cover and utilisation', () => {
    const r = measureBill(sample('focus-1.5-sample.csv'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const b = r.bill;
    expect(b.currency).toBe('USD');
    expect(b.months).toBe(2);
    expect(b.bill).toBeCloseTo(5847.33 / 2, 6); // Σ BilledCost ÷ 2 months
    expect(b.committedShare).toBeCloseTo(800 / (800 + 4749.93), 9); // Committed ÷ (Committed + Standard)
    expect(b.cover).toBeCloseTo(800 / (800 + 4749.93) / 0.6, 9);
    expect(b.unusedPerMonth).toBeCloseTo(79.6 / 2, 9);
    expect(b.utilisation).toBeCloseTo(720.4 / 800, 9);
  });

  it('refuses other FOCUS datasets with a plain reason', () => {
    const r = measureBill(sample('focus-1.5-sku-price-sample.csv'));
    expect(r).toEqual({ ok: false, problem: { kind: 'dataset', dataset: 'sku-price' } });
  });

  it('the measured answers feed the same cloud check', () => {
    const r = measureBill(sample('focus-1.5-sample.csv'));
    if (!r.ok) throw new Error('sample should read');
    const out = evaluateCloud({ bill: r.bill.bill, cover: r.bill.cover!, traced: 0.5 });
    expect(out.saving.value).toBeCloseTo(r.bill.bill * 0.6 * (0.8 - r.bill.cover!) * 0.28, 9);
  });

  it('a measured share link keeps the "From your bill" facts', () => {
    const s = {
      check: 'cloud' as const,
      cloud: { bill: 2924, cover: 0.24, traced: 0.5, measured: { months: 2, unusedPerMonth: 39.8, utilisation: 0.9, coverMeasured: true } },
      cur: 'USD' as const,
      lang: 'en' as const,
    };
    const q = toQuery(s);
    expect(q).toContain('source=bill&months=2&unused=39.8&util=90');
    expect(fromQuery(q)).toEqual(s);
    expect(fromQuery(q.replace('months=2', 'months=0'))).toBeNull();
  });
});
