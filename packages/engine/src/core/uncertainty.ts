/**
 * Uncertainty tools for the Model Lab: one-at-a-time sensitivity (tornado)
 * and seeded Monte Carlo with triangular distributions. Seeded so every run,
 * and every thesis figure, can be reproduced exactly.
 */

export interface UncertainParam<I> {
  id: string;
  label: string;
  low: number;
  base: number;
  high: number;
  /** Returns a copy of the inputs with this parameter set to v. */
  apply: (inputs: I, v: number) => I;
}

export interface TornadoBar {
  id: string;
  label: string;
  low: number;
  high: number;
  /** Output when the parameter is at its low and high value. */
  atLow: number;
  atHigh: number;
  swing: number;
}

/** Vary each parameter alone across its range; sort by swing (largest first). */
export function tornado<I>(inputs: I, params: UncertainParam<I>[], metric: (i: I) => number): { base: number; bars: TornadoBar[] } {
  const base = metric(inputs);
  const bars = params.map((p) => {
    const atLow = metric(p.apply(inputs, p.low));
    const atHigh = metric(p.apply(inputs, p.high));
    return { id: p.id, label: p.label, low: p.low, high: p.high, atLow, atHigh, swing: Math.abs(atHigh - atLow) };
  });
  bars.sort((a, b) => b.swing - a.swing);
  return { base, bars };
}

/** mulberry32: small, fast, seeded PRNG (uniform in [0, 1)). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Inverse-CDF sample from a triangular distribution (low ≤ mode ≤ high). */
export function triangular(u: number, low: number, mode: number, high: number): number {
  if (high <= low) return low;
  const c = (mode - low) / (high - low);
  return u < c ? low + Math.sqrt(u * (high - low) * (mode - low)) : high - Math.sqrt((1 - u) * (high - low) * (high - mode));
}

/** Linear-interpolated percentile of a sorted array, p in [0, 1]. */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

export interface MonteCarloResult {
  runs: number;
  seed: number;
  p10: number;
  p50: number;
  p90: number;
  mean: number;
  /** Share of runs where the metric is above the threshold (default 0). */
  probAbove: number;
  threshold: number;
  samples: number[];
}

/** Sample every parameter from triangular(low, base, high) and evaluate the metric. */
export function monteCarlo<I>(inputs: I, params: UncertainParam<I>[], metric: (i: I) => number, opts: { runs?: number; seed?: number; threshold?: number } = {}): MonteCarloResult {
  const runs = opts.runs ?? 2000, seed = opts.seed ?? 20261219, threshold = opts.threshold ?? 0;
  const rnd = seededRandom(seed);
  const out: number[] = [];
  for (let k = 0; k < runs; k++) {
    let x = inputs;
    for (const p of params) x = p.apply(x, triangular(rnd(), p.low, p.base, p.high));
    const v = metric(x);
    if (Number.isFinite(v)) out.push(v);
  }
  const sorted = [...out].sort((a, b) => a - b);
  return {
    runs: out.length, seed, threshold,
    p10: percentile(sorted, 0.1), p50: percentile(sorted, 0.5), p90: percentile(sorted, 0.9),
    mean: out.reduce((s, v) => s + v, 0) / (out.length || 1),
    probAbove: out.filter((v) => v > threshold).length / (out.length || 1),
    samples: sorted,
  };
}
