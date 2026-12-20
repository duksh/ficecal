import { describe, expect, it } from 'vitest';
import { aiSupportWhatIf, applyWhatIfs, commitWhatIf, evaluateBusiness, BusinessInputError, type BusinessInputs } from '../src/start/businessCheck';
import { fromQuery, toQuery } from '../src/start/share';
import { customerValue, projectMonths } from '../src/start/businessCheck';
import { parseTags, splitCsvText } from '../src/start/tagSplit';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The café-style example used on the page and in the mock-up (MUR).
const CAFE: BusinessInputs = { fixed: 300_000, price: 1_000, other: 350, cloud: 50, ai: 0, customers: 300, growth: 0.08 };

describe('evaluateBusiness', () => {
  it('works out the café example: 500 customers, loss today, month 7, cash needed', () => {
    const r = evaluateBusiness(CAFE);
    expect(r.costPerCustomer).toBe(400);
    expect(r.margin).toBe(600);
    expect(r.breakEven).toBe(500);
    expect(r.profitToday).toBe(-120_000);
    expect(r.state).toBe('loss');
    // 300 × 1.08^k ≥ 500 first at k = 7 (300 × 1.08^6 = 476.06, × 1.08^7 = 514.15)
    expect(r.months).toBe(7);
    // Sum of monthly losses for months 0..6
    let lost = 0;
    for (let k = 0; k < 7; k++) lost += 300_000 - 300 * 1.08 ** k * 600;
    expect(r.cash).toBeCloseTo(lost, 6);
    expect(r.cash).toBeGreaterThan(490_000);
    expect(r.cash).toBeLessThan(500_000);
    expect(r.priceToday).toBe(1_400);
  });

  it('matches the model-spec worked example (F 10,000, v 20, ARPU 70 → 200)', () => {
    expect(evaluateBusiness({ fixed: 10_000, price: 70, other: 20, cloud: 0, ai: 0 }).breakEven).toBe(200);
  });

  it('says profit when today is past break-even, with no months or cash needed', () => {
    const r = evaluateBusiness({ ...CAFE, customers: 800 });
    expect(r.state).toBe('profit');
    expect(r.profitToday).toBe(180_000);
    expect(r.months).toBe(0);
    expect(r.cash).toBe(0);
  });

  it('says break-even within 1% of fixed costs', () => {
    expect(evaluateBusiness({ ...CAFE, customers: 500 }).state).toBe('even');
    expect(evaluateBusiness({ ...CAFE, customers: 499 }).state).toBe('even');
  });

  it('says never when each customer costs more than they pay', () => {
    const r = evaluateBusiness({ ...CAFE, price: 400 });
    expect(r.state).toBe('never');
    expect(r.breakEven).toBeNull();
    expect(r.months).toBeNull();
    expect(r.cash).toBeNull();
  });

  it('gives no date without growth, and no "when" without customers', () => {
    expect(evaluateBusiness({ ...CAFE, growth: 0 }).months).toBeNull();
    const r = evaluateBusiness({ ...CAFE, customers: undefined });
    expect(r.breakEven).toBe(500);
    expect(r.profitToday).toBeNull();
    expect(r.priceToday).toBeNull();
    expect(r.months).toBeNull();
  });

  it('adds one-off setup to the cash needed', () => {
    expect(evaluateBusiness(CAFE, 500_000).cash).toBeCloseTo(evaluateBusiness(CAFE).cash! + 500_000, 6);
  });

  it('rejects negative numbers and growth above 100%', () => {
    expect(() => evaluateBusiness({ ...CAFE, fixed: -1 })).toThrow(BusinessInputError);
    expect(() => evaluateBusiness({ ...CAFE, growth: 2 })).toThrow(BusinessInputError);
  });
});

describe('what-ifs', () => {
  it('commitment: moves 48% of cloud per customer into fixed costs at a 28% discount', () => {
    const c = commitWhatIf(CAFE)!;
    expect(c.fixedAdd).toBeCloseTo(5_184, 6); // 50 × 300 × 0.48 × 0.72
    expect(c.cloudAfter).toBeCloseTo(26, 6);
    expect(c.breakEvenUse).toBeCloseTo(0.72, 6);
    const { inputs } = applyWhatIfs(CAFE, { commit: true, aiSupport: false }, 'MUR');
    const r = evaluateBusiness(inputs);
    expect(r.costPerCustomer).toBeCloseTo(376, 6);
    // 305,184 ÷ 624 = 489.1 → 490
    expect(r.breakEven).toBe(490);
  });

  it('commitment needs customers and a cloud cost', () => {
    expect(commitWhatIf({ ...CAFE, customers: undefined })).toBeNull();
    expect(commitWhatIf({ ...CAFE, cloud: 0 })).toBeNull();
  });

  it('AI support: swaps people cost per ticket for the AI check’s blended cost, and adds setup', () => {
    const a = aiSupportWhatIf('MUR');
    expect(a.handPerTicket).toBe(95);
    expect(a.aiPerTicket).toBeGreaterThan(0);
    expect(a.aiPerTicket).toBeLessThan(95);
    expect(a.otherCut).toBeCloseTo(47.5, 6);
    expect(a.setup).toBe(500_000);
    const { inputs, setup } = applyWhatIfs(CAFE, { commit: false, aiSupport: true }, 'MUR');
    expect(inputs.other).toBeCloseTo(302.5, 6);
    expect(inputs.ai).toBeCloseTo(0.5 * a.aiPerTicket, 6);
    expect(setup).toBe(500_000);
    expect(evaluateBusiness(inputs, setup).breakEven!).toBeLessThan(500);
  });
});

describe('business share link', () => {
  it('round-trips the inputs and what-ifs', () => {
    const q = toQuery({ check: 'business', business: CAFE, whatIfs: { commit: true, aiSupport: false }, cur: 'MUR', lang: 'fr' });
    expect(q).toContain('check=business');
    const back = fromQuery(q);
    expect(back).toEqual({ check: 'business', business: CAFE, whatIfs: { commit: true, aiSupport: false }, cur: 'MUR', lang: 'fr' });
  });

  it('keeps customers and growth optional', () => {
    const b = { fixed: 1000, price: 50, other: 10, cloud: 0, ai: 0 };
    const back = fromQuery(toQuery({ check: 'business', business: b, whatIfs: { commit: false, aiSupport: false }, cur: 'EUR', lang: 'en' }));
    expect(back).toEqual({ check: 'business', business: b, whatIfs: { commit: false, aiSupport: false }, cur: 'EUR', lang: 'en' });
  });

  it('refuses a broken link', () => {
    expect(fromQuery('check=business&fixed=-5&price=10&other=1&cloud=0&ai=0')).toBeNull();
    expect(fromQuery('check=business&price=10')).toBeNull();
  });
});


describe('customer value (LTV:CAC)', () => {
  it('works out lifetime, LTV, ratio and payback for the café example', () => {
    const v = customerValue({ ...CAFE, churn: 0.03, cac: 2_000 });
    expect(v.margin).toBe(600);
    expect(v.lifetimeMonths).toBeCloseTo(33.333, 3);
    expect(v.ltv).toBeCloseTo(20_000, 6);
    expect(v.ratio).toBeCloseTo(10, 6);
    expect(v.paybackMonths).toBeCloseTo(3.333, 3);
    expect(v.verdict).toBe('healthy');
  });

  it('calls a ratio between 1 and 3 thin, under 1 losing, and needs churn for LTV', () => {
    expect(customerValue({ ...CAFE, churn: 0.1, cac: 3_000 }).verdict).toBe('thin'); // LTV 6,000 → 2:1
    expect(customerValue({ ...CAFE, churn: 0.5, cac: 3_000 }).verdict).toBe('losing'); // LTV 1,200
    const noChurn = customerValue({ ...CAFE, cac: 2_000 });
    expect(noChurn.ltv).toBeNull();
    expect(noChurn.verdict).toBe('unknown');
    expect(noChurn.paybackMonths).toBeCloseTo(3.333, 3);
    expect(customerValue({ ...CAFE, price: 300, churn: 0.03, cac: 10 }).verdict).toBe('losing');
  });

  it('thin when payback is over 12 months even with a good ratio', () => {
    // margin 600, CAC 9,000 → 15 months; churn 1% → LTV 60,000 → 6.7:1
    expect(customerValue({ ...CAFE, churn: 0.01, cac: 9_000 }).verdict).toBe('thin');
  });
});

describe('margin over the next months', () => {
  it('keeps gross margin flat while operating margin climbs with growth', () => {
    const p = projectMonths(CAFE)!;
    expect(p).toHaveLength(12);
    expect(p[0]!.grossMargin).toBeCloseTo(0.6, 6);
    expect(p[11]!.grossMargin).toBeCloseTo(0.6, 6);
    expect(p[0]!.operatingMargin).toBeCloseTo(-120_000 / 300_000, 6);
    expect(p[11]!.operatingMargin!).toBeGreaterThan(0);
    expect(p[7]!.profit).toBeGreaterThan(0);
    expect(p[6]!.profit).toBeLessThan(0);
  });
  it('needs customers today', () => {
    expect(projectMonths({ ...CAFE, customers: undefined })).toBeNull();
  });
});

describe('cloud cost split by FOCUS Tags', () => {
  it('splits the sample bill by team, with the untagged cost last', () => {
    const text = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-sample.csv'), 'utf8');
    const r = splitCsvText(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.split.currency).toBe('USD');
    expect(r.split.months).toBe(2);
    expect(r.split.keys).toEqual(['team']);
    const g = r.split.groups.team!;
    expect(g.map((x) => x.value)).toEqual(['app', 'data', null]);
    expect(g[0]!.perMonth).toBeCloseTo(1_891.215, 3);
    expect(g[1]!.perMonth).toBeCloseTo(483.75, 3);
    expect(g[2]!.perMonth).toBeCloseTo(548.7, 3);
    expect(g[2]!.share).toBeCloseTo(1_097.4 / 5_847.33, 4);
  });

  it('reads tag JSON safely', () => {
    expect(parseTags('{"team":"app","cost":3,"empty":""}')).toEqual({ team: 'app', cost: '3' });
    expect(parseTags('not json')).toEqual({});
    expect(parseTags('[1,2]')).toEqual({});
  });

  it('reports a bill without tags or without the columns', () => {
    expect(splitCsvText('BilledCost,BillingCurrency,BillingPeriodStart,Tags\n10,USD,2025-10-01,\n')).toEqual({ ok: false, problem: 'noTags' });
    expect(splitCsvText('BilledCost,BillingCurrency\n10,USD\n')).toEqual({ ok: false, problem: 'columns' });
  });
});

describe('share link with churn and acquisition cost', () => {
  it('round-trips churn and CAC', () => {
    const b = { ...CAFE, churn: 0.03, cac: 2_000 };
    expect(fromQuery(toQuery({ check: 'business', business: b, whatIfs: { commit: false, aiSupport: false }, cur: 'MUR', lang: 'en' }))).toEqual({
      check: 'business', business: b, whatIfs: { commit: false, aiSupport: false }, cur: 'MUR', lang: 'en',
    });
  });
});
