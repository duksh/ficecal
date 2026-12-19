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

describe('Cache cost efficiency in the Use-Case Check', () => {
  it('worked example: 54% (no cache writes)', () => {
    expect(evaluateUseCase(EXAMPLE_INPUTS).cacheCostEfficiency).toBeCloseTo(0.54, 10);
  });
  it('heavy writes with few reads → negative efficiency and a "cache loses money" action that saves money', () => {
    const r = evaluateUseCase({
      ...EXAMPLE_INPUTS,
      tokensPerCall: { inputUncached: 200, cacheRead: 100, cacheWrite: 2700, output: 400, reasoning: 800 },
    });
    expect(r.cacheCostEfficiency!).toBeLessThan(0);
    const a = r.actions.find((x) => x.id === 'cache-write');
    expect(a).toBeDefined();
    expect(a!.deltaPerTask!).toBeLessThan(0);
  });
  it('no cache-write price → writes billed at the normal input price (efficiency stays ≥ 0)', () => {
    const r = evaluateUseCase({
      ...EXAMPLE_INPUTS,
      pricesUsd: { inputPerM: 3, cacheReadPerM: 0.3, outputPerM: 15 },
      tokensPerCall: { inputUncached: 0, cacheRead: 0, cacheWrite: 3000, output: 400, reasoning: 800 },
    });
    expect(r.cacheCostEfficiency).toBeCloseTo(0, 10);
  });
});

describe('Big-T in the Use-Case Check', () => {
  it('worked example is T(n·k) with 6 calls; results unchanged by agent depth 1', () => {
    const r = evaluateUseCase(EXAMPLE_INPUTS);
    expect(r.bigT).toBe('T(n·k)');
    expect(r.totalCalls).toBe(6);
    expect(r.tokenCostPerTask).toBeCloseTo(0.13284 * 46, 6);
  });
  it('agent depth 2 doubles calls and token cost; without a hard stop it is T(∞) and the first action is a hard stop', () => {
    const r1 = evaluateUseCase(EXAMPLE_INPUTS);
    const r = evaluateUseCase({ ...EXAMPLE_INPUTS, agentDepth: 2, hasHardLimit: false });
    expect(r.totalCalls).toBe(12);
    expect(r.tokenCostPerTask).toBeCloseTo(2 * r1.tokenCostPerTask, 8);
    expect(r.bigT).toBe('T(∞)');
    expect(r.actions[0]!.id).toBe('hard-limit');
    expect(r.actions[0]!.deltaPerTask).toBeUndefined();
  });
  it('demand path: 12 months at 5 %/month; month 1 total AI cost = tasks × TCA per task', () => {
    const r = evaluateUseCase(EXAMPLE_INPUTS);
    expect(r.demand).toHaveLength(12);
    expect(r.demand[0]!.totalAiCost).toBeCloseTo(EXAMPLE_INPUTS.tasksPerMonth * r.tcaPerTask.value, 6);
    expect(r.demand[11]!.totalAiCost / r.demand[0]!.totalAiCost).toBeCloseTo(1.05 ** 11, 8);
  });
  it('rejects agent depth below 1', () => {
    expect(() => evaluateUseCase({ ...EXAMPLE_INPUTS, agentDepth: 0 })).toThrow(InputError);
  });
});
