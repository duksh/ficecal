import { describe, it, expect } from 'vitest';
import { evaluateUseCase, EXAMPLE_INPUTS, InputError } from '../src/lib/useCase';

describe('AI Use-Case Check logic', () => {
  it('reproduces the plan §4.3 example in MUR (FX 46)', () => {
    const r = evaluateUseCase(EXAMPLE_INPUTS);
    expect(r.tokenCostPerTask).toBeCloseTo(0.13284 * 46, 6);
    expect(r.tcaPerTask.value).toBeCloseTo(0.6642 * 46, 3);
    expect(r.costPerOutcome.value).toBeCloseTo((0.6642 * 46) / 0.85, 3);
    expect(r.cacheHitRate).toBeCloseTo(0.6, 10);
  });

  it('cost range brackets the central value (lower token share → higher cost)', () => {
    const r = evaluateUseCase(EXAMPLE_INPUTS);
    expect(r.costPerOutcome.low).toBeLessThan(r.costPerOutcome.value);
    expect(r.costPerOutcome.high).toBeGreaterThan(r.costPerOutcome.value);
    expect(r.monthlySaving.low).toBeLessThan(r.monthlySaving.high);
  });

  it('blended cost = TCA + (1 − s) × human cost; saving and payback follow', () => {
    const r = evaluateUseCase(EXAMPLE_INPUTS);
    const blended = r.tcaPerTask.value + 0.15 * 95;
    expect(r.blendedCostPerTask.value).toBeCloseTo(blended, 6);
    expect(r.monthlySaving.value).toBeCloseTo(20_000 * (95 - blended), 3);
    expect(r.paybackMonths.value).toBeCloseTo(500_000 / r.monthlySaving.value, 6);
    expect(r.verdict).toBe('saves');
  });

  it('flags a use case that costs more than humans', () => {
    const r = evaluateUseCase({ ...EXAMPLE_INPUTS, humanCostPerTask: 5, successRate: 0.5 });
    expect(r.verdict).toBe('costs-more');
    expect(r.paybackMonths.value).toBeNull();
  });

  it('suggests at most 3 actions, the most valuable quantified one first', () => {
    const r = evaluateUseCase(EXAMPLE_INPUTS);
    expect(r.actions.length).toBeLessThanOrEqual(3);
    const deltas = r.actions.map((a) => a.deltaPerTask ?? 0);
    expect(deltas).toEqual([...deltas].sort((a, b) => a - b));
    expect(r.actions[0]!.deltaPerTask!).toBeLessThan(0);
  });

  it('rejects impossible inputs with a readable message', () => {
    expect(() => evaluateUseCase({ ...EXAMPLE_INPUTS, successRate: 0 })).toThrow(InputError);
    expect(() => evaluateUseCase({ ...EXAMPLE_INPUTS, fxRate: NaN })).toThrow(/exchange rate/);
  });
});

describe('action deltas hold non-token costs fixed', () => {
  it('halving reasoning saves only the reasoning token cost', () => {
    const r = evaluateUseCase(EXAMPLE_INPUTS);
    const a = r.actions.find((x) => x.id === 'reasoning')!;
    // 6 calls × 400 reasoning tokens saved × $15/1M × 46 MUR/USD = MUR 1.656
    expect(a.deltaPerTask!).toBeCloseTo(-1.656, 6);
  });
});
