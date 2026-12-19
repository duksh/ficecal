import { describe, it, expect } from 'vitest';
import { estimateCarbon, compareRegions } from '../src';
import grid from '../../data/gcp-region-carbon-2025.json';

const byRegion = Object.fromEntries(grid.regions.map((r) => [r.region, r]));

describe('carbon (spec §6)', () => {
  it('1,000 kWh in us-central1 (431.95 g/kWh), PUE 1.1 → 475.1 kg', () => {
    const r = estimateCarbon({ energyKWh: 1000, region: byRegion['us-central1']! });
    expect(r.operationalKg).toBeCloseTo(475.145, 3);
    expect(r.embodiedKg).toBe(0);
  });

  it('embodied share 20% grosses up total so embodied = 20% of total', () => {
    const r = estimateCarbon({ energyKWh: 100, region: { region: 'x', gridIntensity_gPerKWh: 500 }, pue: 1, embodiedShare: 0.2 });
    expect(r.embodiedKg / r.totalKg).toBeCloseTo(0.2, 10);
  });

  it('region what-if ranks lowest carbon first', () => {
    const ranked = compareRegions(1000, [byRegion['asia-south1']!, byRegion['europe-west1']!, byRegion['us-central1']!]);
    expect(ranked[0]!.region).toBe('europe-west1');
  });

  it('data file carries its source and year', () => {
    expect(grid.source).toMatch(/region-carbon-info/);
    expect(grid.year).toBe(2025);
  });
});
