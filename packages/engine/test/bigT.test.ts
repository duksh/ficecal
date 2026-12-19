import { describe, it, expect } from 'vitest';
import { classifyBigT, forecastDemand, callsPerRequestTotal, BIG_T_LADDER } from '../src';

describe('Big-T classification (Tokenomics Foundation, provisional)', () => {
  it('one call → T(n); several calls → T(n·k)', () => {
    expect(classifyBigT({ callsPerRequest: 1, agentDepth: 1, hasHardLimit: false })).toBe('T(n)');
    expect(classifyBigT({ callsPerRequest: 6, agentDepth: 1, hasHardLimit: false })).toBe('T(n·k)');
  });
  it('agents calling agents → T(n·k·a) with a hard stop, T(∞) without', () => {
    expect(classifyBigT({ callsPerRequest: 3, agentDepth: 2, hasHardLimit: true })).toBe('T(n·k·a)');
    expect(classifyBigT({ callsPerRequest: 3, agentDepth: 2, hasHardLimit: false })).toBe('T(∞)');
  });
  it('rejects agent depth below 1', () => {
    expect(() => classifyBigT({ callsPerRequest: 1, agentDepth: 0, hasHardLimit: true })).toThrow();
  });
  it('total calls = k × a; ladder has six rungs', () => {
    expect(callsPerRequestTotal({ callsPerRequest: 3, agentDepth: 2 })).toBe(6);
    expect(BIG_T_LADDER.map((r) => r.cls)).toEqual(['T(1)', 'T(log n)', 'T(n)', 'T(n·k)', 'T(n·k·a)', 'T(∞)']);
  });
});

describe('Demand forecast with Jevons rebound', () => {
  const base = { tasksMonth1: 1000, tokenCostPerTask: 2, otherCostPerTask: 8, months: 12 };
  it('flat: no growth, no price change → same every month', () => {
    const f = forecastDemand({ ...base, growthPerMonth: 0, priceChangePerMonth: 0, reboundElasticity: 0 });
    expect(f).toHaveLength(12);
    expect(f[11]!.tokenSpend).toBeCloseTo(2000, 10);
    expect(f[11]!.totalAiCost).toBeCloseTo(10000, 10);
  });
  it('5 %/month growth → month 12 = 1.05^11 × month 1', () => {
    const f = forecastDemand({ ...base, growthPerMonth: 0.05, priceChangePerMonth: 0, reboundElasticity: 0 });
    expect(f[11]!.tasks).toBeCloseTo(1000 * 1.05 ** 11, 8);
  });
  it('elasticity 1 → token spend flat while prices fall (more use offsets cheaper tokens)', () => {
    const f = forecastDemand({ ...base, growthPerMonth: 0, priceChangePerMonth: -0.03, reboundElasticity: 1 });
    expect(f[11]!.tokenSpend).toBeCloseTo(2000, 8);
    expect(f[11]!.tasks).toBeGreaterThan(1000);
  });
  it('elasticity > 1 → token spend rises as prices fall (Jevons paradox)', () => {
    const f = forecastDemand({ ...base, growthPerMonth: 0, priceChangePerMonth: -0.03, reboundElasticity: 1.5 });
    expect(f[11]!.tokenSpend).toBeGreaterThan(f[0]!.tokenSpend);
  });
  it('rejects bad inputs', () => {
    expect(() => forecastDemand({ ...base, months: 0, growthPerMonth: 0, priceChangePerMonth: 0, reboundElasticity: 0 })).toThrow();
    expect(() => forecastDemand({ ...base, growthPerMonth: 0, priceChangePerMonth: 0, reboundElasticity: -1 })).toThrow();
  });
});
