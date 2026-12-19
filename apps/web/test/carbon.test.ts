import { describe, it, expect } from 'vitest';
import { evaluateCarbon, findRegion, mass, DEFAULT_CARBON, REGIONS, CarbonInputError } from '../src/lib/carbon';

describe('carbon per task', () => {
  it('returns null until energy per task is entered (no hidden default)', () => {
    expect(evaluateCarbon(DEFAULT_CARBON, 20_000, 0.85)).toBeNull();
  });

  it('g per task = Wh/1000 × PUE × grid; outcome divides by success; month multiplies by tasks', () => {
    const c = { ...DEFAULT_CARBON, energyWhPerTask: 1.44, pue: 1 };
    const grid = findRegion('africa-south1').gridIntensity_gPerKWh;
    const r = evaluateCarbon(c, 20_000, 0.85)!;
    expect(r.gPerTask).toBeCloseTo((1.44 / 1000) * grid, 9);
    expect(r.gPerOutcome).toBeCloseTo(r.gPerTask / 0.85, 9);
    expect(r.kgPerMonth).toBeCloseTo((r.gPerTask * 20_000) / 1000, 9);
  });

  it('ranks every region lowest first and reports the cut versus the chosen region', () => {
    const r = evaluateCarbon({ ...DEFAULT_CARBON, energyWhPerTask: 2 }, 1000, 1)!;
    expect(r.regions).toHaveLength(REGIONS.length);
    const g = r.regions.map((x) => x.gPerTask);
    expect(g).toEqual([...g].sort((a, b) => a - b));
    const first = r.regions[0]!;
    expect(r.best.region).toBe(first.region);
    expect(r.best.cut).toBeCloseTo(1 - first.gPerTask / r.gPerTask, 9);
  });

  it('CFE method lowers intensity by the carbon-free share', () => {
    const base = { ...DEFAULT_CARBON, energyWhPerTask: 1, region: 'europe-west1' };
    const loc = evaluateCarbon(base, 1, 1)!;
    const cfe = evaluateCarbon({ ...base, method: 'cfe' }, 1, 1)!;
    expect(cfe.gPerTask).toBeCloseTo(loc.gPerTask * (1 - findRegion('europe-west1').cfe!), 9);
  });

  it('rejects impossible inputs', () => {
    expect(() => evaluateCarbon({ ...DEFAULT_CARBON, energyWhPerTask: -1 }, 1, 1)).toThrow(CarbonInputError);
    expect(() => evaluateCarbon({ ...DEFAULT_CARBON, energyWhPerTask: 1, pue: 0.9 }, 1, 1)).toThrow(CarbonInputError);
  });

  it('formats mass in g, kg or t', () => {
    expect(mass(0.5)).toBe('0.5 g CO₂e');
    expect(mass(2500)).toBe('2.5 kg CO₂e');
    expect(mass(3_200_000)).toBe('3.2 t CO₂e');
  });
});
