import { describe, it, expect } from 'vitest';
import { evaluateCommitment } from '@ficecal/engine';
import { evaluateCloud, verdictFor, CloudInputError } from '../src/start/cloudCheck';
import { evaluateAi, toUseCaseInputs } from '../src/start/aiCheck';
import { EXAMPLE_INPUTS, evaluateUseCase } from '../src/lib/useCase';
import { fromQuery, toQuery, shareUrl, queryFromHash } from '../src/start/share';
import { convert, fmtMoney } from '../src/start/money';

describe('cloud check', () => {
  it('matches the worked example: Rs 2,000,000 bill, 25% cover → Rs 184,800 (9.2%)', () => {
    const r = evaluateCloud({ bill: 2_000_000, cover: 0.25, traced: 0.65 });
    expect(r.saving.value).toBeCloseTo(184_800, 6);
    expect(r.saving.high).toBeCloseTo(1_200_000 * 0.55 * 0.46, 6);
    expect(r.savingShare).toBeCloseTo(0.0924, 6);
    expect(r.verdict).toBe('clear');
    expect(r.untraced).toBeCloseTo(0.35, 9);
  });

  it('is the difference of two engine evaluateCommitment runs', () => {
    const U = 500_000 * 0.6;
    const today = evaluateCommitment({ onDemandUsage: U, commitment: U * 0.4, discountRate: 0.28 });
    const target = evaluateCommitment({ onDemandUsage: U, commitment: U * 0.8, discountRate: 0.28 });
    expect(evaluateCloud({ bill: 500_000, cover: 0.4, traced: 1 }).saving.value).toBeCloseTo(target.savings - today.savings, 9);
  });

  it('gives no commitment saving once cover reaches the 80% target', () => {
    const r = evaluateCloud({ bill: 1000, cover: 0.9, traced: 1 });
    expect(r.saving.value).toBe(0);
    expect(r.verdict).toBe('wellRun');
  });

  it('uses the verdict thresholds 8% and 2%', () => {
    expect(verdictFor(0.08)).toBe('clear');
    expect(verdictFor(0.05)).toBe('some');
    expect(verdictFor(0.019)).toBe('wellRun');
  });

  it('adds cost per customer only when customers are given', () => {
    expect(evaluateCloud({ bill: 2_000_000, cover: 0.25, traced: 0.65 }).perCustomer).toBeNull();
    const r = evaluateCloud({ bill: 2_000_000, cover: 0.25, traced: 0.65, customers: 40_000 });
    expect(r.perCustomer!.now).toBe(50);
    expect(r.perCustomer!.after).toBeCloseTo((2_000_000 - 184_800) / 40_000, 9);
  });

  it('labels waste "Not measured" and the discount "Cited" with a source', () => {
    const a = evaluateCloud({ bill: 1, cover: 0, traced: 0 }).assumptions;
    expect(a.find((x) => x.id === 'waste')).toMatchObject({ value: null, evidence: 'notMeasured' });
    expect(a.find((x) => x.id === 'discount')).toMatchObject({ value: 0.28, evidence: 'cited' });
    expect(a.find((x) => x.id === 'discount')!.source).toMatch(/^https:\/\/cloud\.google\.com\//);
  });

  it('rejects impossible answers with the fields named', () => {
    expect(() => evaluateCloud({ bill: 0, cover: 1.2, traced: 0.5 })).toThrow(CloudInputError);
    try {
      evaluateCloud({ bill: 0, cover: 1.2, traced: 0.5 });
    } catch (e) {
      expect((e as CloudInputError).fields).toEqual(['bill', 'cover']);
    }
  });
});

describe('AI check', () => {
  it('the support preset in MUR reproduces the full check’s example exactly', () => {
    const quick = evaluateAi({ task: 'support', tasksPerMonth: 20_000, humanCostPerTask: 95, currency: 'MUR' });
    const full = evaluateUseCase(EXAMPLE_INPUTS);
    expect(quick.result.monthlySaving).toEqual(full.monthlySaving);
    expect(quick.result.verdict).toBe(full.verdict);
  });

  it('scales the setup cost and price conversion with the currency', () => {
    const eur = toUseCaseInputs({ task: 'documents', tasksPerMonth: 1000, humanCostPerTask: 10, currency: 'EUR' });
    expect(eur.fxRate).toBe(0.92);
    expect(eur.setupCost).toBe(Math.round(convert(500_000, 'MUR', 'EUR')));
    expect(eur.callsPerTask).toBe(3);
  });

  it('says "costs more" when the hand cost is tiny', () => {
    expect(evaluateAi({ task: 'drafting', tasksPerMonth: 1000, humanCostPerTask: 0.01, currency: 'USD' }).result.verdict).toBe('costs-more');
  });
});

describe('share links', () => {
  it('round-trips a cloud answer, with tidy percentages', () => {
    const s = { check: 'cloud' as const, cloud: { bill: 2_000_000, cover: 0.082 * 3, traced: 0.65, customers: 40_000 }, cur: 'MUR' as const, lang: 'en' as const };
    const q = toQuery(s);
    expect(q).toContain('cover=24.6&');
    const back = fromQuery(q)!;
    expect(back.check === 'cloud' && back.cloud.cover).toBeCloseTo(0.246, 12);
    expect(back).toMatchObject({ check: 'cloud', cur: 'MUR', lang: 'en', cloud: { bill: 2_000_000, traced: 0.65, customers: 40_000 } });
  });

  it('round-trips an AI answer in French', () => {
    const s = { check: 'ai' as const, task: 'documents' as const, volume: 500, hand: 12.5, cur: 'EUR' as const, lang: 'fr' as const };
    expect(fromQuery(queryFromHash(shareUrl(s)))).toEqual(s);
    expect(shareUrl(s)).toMatch(/^https:\/\/duksh\.github\.io\/ficecal\/#\/start\?check=ai&/);
  });

  it('refuses incomplete or out-of-range links', () => {
    expect(fromQuery('check=cloud&bill=100&cover=120&traced=10')).toBeNull();
    expect(fromQuery('check=ai&task=hack&volume=10&hand=1')).toBeNull();
    expect(fromQuery('check=cloud&bill=&cover=10&traced=10')).toBeNull();
    expect(fromQuery('')).toBeNull();
  });

  it('falls back to MUR and English for unknown currency or language', () => {
    expect(fromQuery('check=ai&task=support&volume=1&hand=1&cur=XXX&lang=de')).toMatchObject({ cur: 'MUR', lang: 'en' });
  });
});

describe('money', () => {
  it('formats with the local symbol and grouping', () => {
    const f = (...a: Parameters<typeof fmtMoney>) => fmtMoney(...a).replace(/\s/g, ' ');
    expect(f(2_000_000, 'MUR', 'en')).toBe('Rs 2,000,000');
    expect(f(2_000_000, 'INR', 'en')).toBe('₹20,00,000');
    expect(f(2_000_000, 'EUR', 'fr')).toBe('2 000 000 €');
    expect(f(4.5, 'USD', 'en')).toBe('$4.50');
  });
});
