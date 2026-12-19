/**
 * Carbon per task for the AI Use-Case Check (AAPGF Layer 4).
 *
 * All maths comes from @ficecal/engine `estimateCarbon`; this file only
 * converts units (Wh → kWh, kg → g), spreads failed attempts over successes,
 * and compares regions using the dated Google Cloud region data.
 */
import { estimateCarbon, type RegionCarbon } from '@ficecal/engine';
import regionData from '@ficecal/data/gcp-region-carbon-2025.json';

export interface CarbonInputs {
  /** Energy for one task (all model calls), in watt-hours. null = not entered yet. */
  energyWhPerTask: number | null;
  /** Where the energy figure came from, kept in the scenario file. */
  energySource: string;
  region: string;
  method: 'location' | 'cfe';
  /** Power Usage Effectiveness. 1 when the energy figure already includes data-centre overhead. */
  pue: number;
}

export interface RegionRow extends RegionCarbon {
  location: string;
}

export const REGIONS: RegionRow[] = (regionData.regions as RegionRow[]).slice().sort((a, b) => a.region.localeCompare(b.region));
export const REGION_DATA = { year: regionData.year, source: regionData.source, retrieved: regionData.retrieved };

/**
 * Published reference point (practitioner evidence, not a default):
 * Google, Aug 2025, median Gemini Apps text prompt = 0.24 Wh, measured
 * "comprehensively" (accelerators, host CPU/RAM, idle capacity AND data-centre
 * overhead). Because overhead is already inside the figure, use PUE = 1 with it.
 * Long agentic calls with big contexts or heavy reasoning can use far more.
 */
export const REFERENCE_WH_PER_PROMPT = {
  value: 0.24,
  source: 'Elsworth et al. (2025), Measuring the environmental impact of delivering AI at Google scale, arXiv:2508.15734 — median Gemini Apps text prompt, includes data-centre overhead',
  url: 'https://arxiv.org/abs/2508.15734',
};

export const DEFAULT_CARBON: CarbonInputs = {
  energyWhPerTask: null,
  energySource: '',
  region: 'africa-south1',
  method: 'location',
  pue: 1.1,
};

export interface CarbonResult {
  gPerTask: number;
  gPerOutcome: number;
  kgPerMonth: number;
  /** Every region for the same workload, lowest first. */
  regions: { region: string; location: string; gPerTask: number; kgPerMonth: number }[];
  /** Region with the lowest footprint, and the % cut versus the chosen region. */
  best: { region: string; location: string; cut: number };
  method: 'location' | 'cfe';
}

export class CarbonInputError extends Error {}

export function findRegion(id: string): RegionRow {
  const r = REGIONS.find((x) => x.region === id);
  if (!r) throw new CarbonInputError(`Unknown region ${id}`);
  return r;
}

export function evaluateCarbon(c: CarbonInputs, tasksPerMonth: number, successRate: number): CarbonResult | null {
  if (c.energyWhPerTask === null) return null;
  if (!(c.energyWhPerTask >= 0)) throw new CarbonInputError('Energy per task must be 0 or more.');
  if (!(c.pue >= 1)) throw new CarbonInputError('PUE must be 1 or more.');
  if (!(successRate > 0)) throw new CarbonInputError('Success rate must be above 0.');
  const energyKWh = c.energyWhPerTask / 1000;
  const perTask = (region: RegionCarbon) => estimateCarbon({ energyKWh, region, pue: c.pue, method: c.method }).totalKg * 1000;
  const chosen = findRegion(c.region);
  const gPerTask = perTask(chosen);
  const regions = REGIONS.filter((r) => c.method === 'location' || r.cfe !== undefined)
    .map((r) => {
      const g = perTask(r);
      return { region: r.region, location: r.location, gPerTask: g, kgPerMonth: (g * tasksPerMonth) / 1000 };
    })
    .sort((a, b) => a.gPerTask - b.gPerTask);
  const best = regions[0] ?? { region: chosen.region, location: chosen.location, gPerTask };
  return {
    gPerTask,
    // Failed attempts still used energy, so spread them over the successes.
    gPerOutcome: gPerTask / successRate,
    kgPerMonth: (gPerTask * tasksPerMonth) / 1000,
    regions,
    best: { region: best.region, location: best.location, cut: gPerTask > 0 ? 1 - best.gPerTask / gPerTask : 0 },
    method: c.method,
  };
}

/** Grams, kilograms or tonnes, whichever reads best. */
export function mass(grams: number): string {
  const fmt = (x: number) => x.toLocaleString('en-GB', { maximumFractionDigits: x < 10 ? 2 : x < 100 ? 1 : 0 });
  if (Math.abs(grams) >= 1e6) return `${fmt(grams / 1e6)} t CO₂e`;
  if (Math.abs(grams) >= 1e3) return `${fmt(grams / 1e3)} kg CO₂e`;
  return `${fmt(grams)} g CO₂e`;
}
