/**
 * Operational + embodied carbon estimate (AAPGF Layer 4).
 *
 *   operational kgCO2e = energy_kWh × PUE × gridIntensity_g/kWh ÷ 1000
 *   embodied kgCO2e    = operational × embodiedShare / (1 − embodiedShare)
 *
 * Two grid methods:
 *   'location' — the region's average grid intensity (default, conservative)
 *   'cfe'      — location × (1 − Google CFE%): an APPROXIMATION of the
 *                effect of carbon-free energy matching. Label as estimate.
 *
 * Energy per task for AI inference is not published consistently by
 * providers, so it is always a user/assumed input — never a hidden default.
 */

export interface RegionCarbon {
  region: string;
  gridIntensity_gPerKWh: number;
  /** Carbon-free energy share, 0..1, if known. */
  cfe?: number;
}

export interface CarbonInput {
  energyKWh: number;
  region: RegionCarbon;
  /** Power Usage Effectiveness, ≥ 1. Default 1.1 (assumed, hyperscale). */
  pue?: number;
  /** Embodied share of total footprint, 0..<1. Default 0 (not counted). */
  embodiedShare?: number;
  method?: 'location' | 'cfe';
}

export interface CarbonResult {
  operationalKg: number;
  embodiedKg: number;
  totalKg: number;
  method: 'location' | 'cfe';
}

export function estimateCarbon(c: CarbonInput): CarbonResult {
  const pue = c.pue ?? 1.1;
  const share = c.embodiedShare ?? 0;
  const method = c.method ?? 'location';
  if (c.energyKWh < 0) throw new RangeError('energyKWh must be ≥ 0');
  if (pue < 1) throw new RangeError('pue must be ≥ 1');
  if (share < 0 || share >= 1) throw new RangeError('embodiedShare must be in [0, 1)');
  let intensity = c.region.gridIntensity_gPerKWh;
  if (method === 'cfe') {
    if (c.region.cfe === undefined) throw new Error(`No CFE value for region ${c.region.region}`);
    intensity *= 1 - c.region.cfe;
  }
  const operationalKg = (c.energyKWh * pue * intensity) / 1000;
  const embodiedKg = share > 0 ? (operationalKg * share) / (1 - share) : 0;
  return { operationalKg, embodiedKg, totalKg: operationalKg + embodiedKg, method };
}

/** Same workload, different regions: carbon ranked lowest first. */
export function compareRegions(energyKWh: number, regions: RegionCarbon[], opts: Omit<CarbonInput, 'energyKWh' | 'region'> = {}) {
  return regions
    .map((region) => ({ region: region.region, ...estimateCarbon({ ...opts, energyKWh, region }) }))
    .sort((a, b) => a.totalKg - b.totalKg);
}
