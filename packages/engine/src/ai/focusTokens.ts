/**
 * Token metrics computed from FOCUS 1.5 Cost and Usage rows.
 * Mirrors the FOCUS AI Model Billing use cases:
 *   "Effective cost per million tokens", "Cache hit rate for token-metered SKUs",
 *   "Input-to-output token ratio by model".
 * Only the columns these metrics need are typed here; the full schema lives
 * in a later @ficecal/focus package.
 */

export interface FocusTokenRow {
  EffectiveCost: number;
  ChargeCategory: string;
  ServiceCategory: string;
  ConsumedQuantity: number | null;
  ConsumedUnit: string | null;
  SkuPriceDetails?: {
    ModelId?: string;
    ModelDeveloper?: string;
    TokenDirection?: 'Input' | 'Output';
    TokenCacheAction?: 'Read' | 'Write' | 'Uncached' | 'Other';
  } | null;
}

/**
 * ConsumedUnit values are provider-defined in FOCUS 1.5 (no fixed list), so we
 * match common spellings. Extend this when a provider export uses another.
 */
export function isTokenUnit(unit: string | null): boolean {
  return !!unit && /^(tokens?|1k tokens|1m tokens)$/i.test(unit.trim());
}

function tokenUsageRows(rows: FocusTokenRow[]): FocusTokenRow[] {
  return rows.filter(
    (r) =>
      r.ChargeCategory === 'Usage' &&
      r.ServiceCategory === 'AI and Machine Learning' &&
      r.ConsumedQuantity !== null &&
      isTokenUnit(r.ConsumedUnit),
  );
}

/** SUM(EffectiveCost) × 1e6 ÷ SUM(ConsumedQuantity), per FOCUS example. */
export function effectiveCostPerMillionTokens(rows: FocusTokenRow[]): number | null {
  const t = tokenUsageRows(rows);
  const qty = t.reduce((s, r) => s + (r.ConsumedQuantity ?? 0), 0);
  if (qty === 0) return null;
  const cost = t.reduce((s, r) => s + r.EffectiveCost, 0);
  return (cost * 1_000_000) / qty;
}

/** Cached-read input tokens ÷ all input tokens. */
export function focusCacheHitRate(rows: FocusTokenRow[]): number | null {
  const input = tokenUsageRows(rows).filter((r) => r.SkuPriceDetails?.TokenDirection === 'Input');
  const total = input.reduce((s, r) => s + (r.ConsumedQuantity ?? 0), 0);
  if (total === 0) return null;
  const read = input
    .filter((r) => r.SkuPriceDetails?.TokenCacheAction === 'Read')
    .reduce((s, r) => s + (r.ConsumedQuantity ?? 0), 0);
  return read / total;
}

/**
 * Cache cost efficiency from FOCUS rows (Tokenomics Foundation Cache Explainer,
 * provisional): 1 − actual input cost ÷ uncached-equivalent input cost.
 * The normal input price of each model is read from its own Uncached Input
 * rows (EffectiveCost ÷ ConsumedQuantity), so it reflects what was really
 * paid. Models with no Uncached Input rows are left out, because their base
 * price is unknown. Null when no model qualifies.
 */
export function focusCacheCostEfficiency(rows: FocusTokenRow[]): number | null {
  const byModel: Record<string, { cost: number; qty: number; uncCost: number; uncQty: number }> = {};
  for (const r of tokenUsageRows(rows)) {
    if (r.SkuPriceDetails?.TokenDirection !== 'Input') continue;
    const id = r.SkuPriceDetails?.ModelId ?? 'unknown';
    const a = (byModel[id] ??= { cost: 0, qty: 0, uncCost: 0, uncQty: 0 });
    const q = r.ConsumedQuantity ?? 0;
    a.cost += r.EffectiveCost;
    a.qty += q;
    if (r.SkuPriceDetails?.TokenCacheAction === 'Uncached') {
      a.uncCost += r.EffectiveCost;
      a.uncQty += q;
    }
  }
  let actual = 0;
  let equivalent = 0;
  for (const a of Object.values(byModel)) {
    if (a.uncQty <= 0 || a.uncCost <= 0) continue;
    actual += a.cost;
    equivalent += a.qty * (a.uncCost / a.uncQty);
  }
  return equivalent > 0 ? 1 - actual / equivalent : null;
}

/** Input ÷ output tokens, grouped by ModelId. */
export function inputOutputRatioByModel(rows: FocusTokenRow[]): Record<string, number | null> {
  const acc: Record<string, { i: number; o: number }> = {};
  for (const r of tokenUsageRows(rows)) {
    const id = r.SkuPriceDetails?.ModelId ?? 'unknown';
    const a = (acc[id] ??= { i: 0, o: 0 });
    if (r.SkuPriceDetails?.TokenDirection === 'Input') a.i += r.ConsumedQuantity ?? 0;
    if (r.SkuPriceDetails?.TokenDirection === 'Output') a.o += r.ConsumedQuantity ?? 0;
  }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v.o > 0 ? v.i / v.o : null]));
}
