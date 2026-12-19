import { describe, it, expect } from 'vitest';
import { effectiveCostPerMillionTokens, focusCacheHitRate, focusCacheCostEfficiency, inputOutputRatioByModel, type FocusTokenRow } from '../src';

const base = { ChargeCategory: 'Usage', ServiceCategory: 'AI and Machine Learning', ConsumedUnit: 'Tokens' };
const rows: FocusTokenRow[] = [
  { ...base, EffectiveCost: 3.0, ConsumedQuantity: 1_000_000, SkuPriceDetails: { ModelId: 'm1', TokenDirection: 'Input', TokenCacheAction: 'Uncached' } },
  { ...base, EffectiveCost: 0.3, ConsumedQuantity: 1_000_000, SkuPriceDetails: { ModelId: 'm1', TokenDirection: 'Input', TokenCacheAction: 'Read' } },
  { ...base, EffectiveCost: 7.5, ConsumedQuantity: 500_000, SkuPriceDetails: { ModelId: 'm1', TokenDirection: 'Output' } },
  // Not token usage — must be excluded:
  { ...base, ChargeCategory: 'Tax', EffectiveCost: 99, ConsumedQuantity: null, ConsumedUnit: null },
  { ...base, ServiceCategory: 'Compute', ConsumedUnit: 'Hours', EffectiveCost: 50, ConsumedQuantity: 10 },
];

describe('FOCUS 1.5 token metrics', () => {
  it('effective cost per million tokens = 10.8 × 1e6 / 2.5e6 = 4.32', () => {
    expect(effectiveCostPerMillionTokens(rows)).toBeCloseTo(4.32, 10);
  });
  it('cache hit rate = 50%', () => {
    expect(focusCacheHitRate(rows)).toBeCloseTo(0.5, 10);
  });
  it('input:output ratio by model = 4', () => {
    expect(inputOutputRatioByModel(rows)).toEqual({ m1: 4 });
  });
  it('returns null with no token rows', () => {
    expect(effectiveCostPerMillionTokens([])).toBeNull();
  });
  it('cache cost efficiency = 1 − 3.3 / (2e6 × $3/1M) = 45%', () => {
    expect(focusCacheCostEfficiency(rows)).toBeCloseTo(1 - 3.3 / 6, 10);
  });
  it('cache cost efficiency is null without Uncached input rows (base price unknown)', () => {
    expect(focusCacheCostEfficiency(rows.filter((r) => r.SkuPriceDetails?.TokenCacheAction !== 'Uncached'))).toBeNull();
  });
});
