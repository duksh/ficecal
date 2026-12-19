import { describe, it, expect } from 'vitest';
import { tokenCostPerTask, tokenCostPerCall, totalCostOfAiPerTask, costPerOutcome, cacheHitRate, blendedCostWithHumanFallback, cacheCostEfficiency, promptCost, uncachedEquivalentPromptCost } from '../src';

const prices = { inputPerM: 3, cacheReadPerM: 0.3, outputPerM: 15 };
const mix = { inputUncached: 1200, cacheRead: 1800, output: 400, reasoning: 800 };

describe('AI token economics (plan §4.3 worked example)', () => {
  it('cost per token → per task: 6 calls ≈ $0.1328', () => {
    const perTask = tokenCostPerTask({ callsPerTask: 6, routes: [{ share: 1, tokensPerCall: mix, prices }] });
    expect(perTask).toBeCloseTo(0.0216 + 0.00324 + 0.108, 10);
  });

  it('TCA at 20% token share → ≈ $0.664; per resolved outcome at 85% → ≈ $0.781', () => {
    const tokens = 0.13284;
    const tca = totalCostOfAiPerTask(tokens, { mode: 'tokenShare', tokenShareOfTCA: 0.2 });
    expect(tca).toBeCloseTo(0.6642, 4);
    expect(costPerOutcome(tca, 0.85)).toBeCloseTo(0.7814, 4);
  });

  it('TCA by explicit components', () => {
    expect(totalCostOfAiPerTask(0.13, { mode: 'components', otherCostPerTask: { orchestration: 0.1, review: 0.4 } })).toBeCloseTo(0.63, 10);
  });

  it('cache hit rate = 1800 / 3000 = 60%', () => {
    expect(cacheHitRate(mix)).toBeCloseTo(0.6, 10);
  });

  it('routing mix weights per-call cost by share', () => {
    const small = { inputPerM: 0.3, cacheReadPerM: 0.03, outputPerM: 1.2 };
    const single = { inputUncached: 1000, cacheRead: 0, output: 1000 };
    const c = tokenCostPerTask({
      callsPerTask: 1,
      routes: [
        { share: 0.7, tokensPerCall: single, prices: small },
        { share: 0.3, tokensPerCall: single, prices },
      ],
    });
    expect(c).toBeCloseTo(0.7 * tokenCostPerCall(single, small) + 0.3 * tokenCostPerCall(single, prices), 12);
  });

  it('rejects route shares that do not sum to 1', () => {
    expect(() => tokenCostPerTask({ callsPerTask: 1, routes: [{ share: 0.5, tokensPerCall: mix, prices }] })).toThrow();
  });

  it('human fallback blended cost', () => {
    expect(blendedCostWithHumanFallback(0.66, 0.85, 2)).toBeCloseTo(0.96, 10);
  });
});

describe('Cache cost efficiency (Tokenomics Foundation Cache Explainer, provisional)', () => {
  const p = { inputPerM: 3, cacheReadPerM: 0.3, cacheWritePerM: 3.75, outputPerM: 15 };
  it('plan example: 1,200 uncached + 1,800 read → 1 − (3.6+0.54)/9 = 54%', () => {
    expect(uncachedEquivalentPromptCost(mix, prices)).toBeCloseTo(0.009, 12);
    expect(promptCost(mix, prices)).toBeCloseTo(0.00414, 12);
    expect(cacheCostEfficiency(mix, prices)).toBeCloseTo(0.54, 10);
  });
  it('writes with few reads lose money: efficiency goes negative', () => {
    // 1,000 written at 1.25×, 100 read at 0.1×, 0 uncached
    const t = { inputUncached: 0, cacheRead: 100, cacheWrite: 1000, output: 0 };
    // actual = 1000·3.75 + 100·0.3 = 3780; equivalent = 1100·3 = 3300 → 1 − 3780/3300
    expect(cacheCostEfficiency(t, p)).toBeCloseTo(1 - 3780 / 3300, 10);
    expect(cacheCostEfficiency(t, p)!).toBeLessThan(0);
  });
  it('no caching at all → 0 (break-even); no input → null', () => {
    expect(cacheCostEfficiency({ inputUncached: 500, cacheRead: 0, output: 10 }, prices)).toBe(0);
    expect(cacheCostEfficiency({ inputUncached: 0, cacheRead: 0, output: 10 }, prices)).toBeNull();
  });
});
