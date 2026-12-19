/**
 * AI token economics: the ladder
 *   cost per TOKEN → cost per TASK → cost per OUTCOME → value
 * (Tokenomics Foundation, "What is AI Tokenomics", 2026; terms provisional).
 *
 * Token types follow FOCUS 1.5 SkuPriceDetails:
 *   TokenDirection   "Input" | "Output"
 *   TokenCacheAction "Read" | "Write" | "Uncached" | "Other"
 * Reasoning ("thinking") tokens are billed as output by most providers but
 * are tracked separately because they are hidden from the user.
 */

/** Tokens used in ONE model call. */
export interface TokenMix {
  inputUncached: number;
  cacheRead: number;
  cacheWrite?: number;
  output: number;
  reasoning?: number;
}

/** Prices per 1 million tokens, in one currency. */
export interface TokenPrices {
  inputPerM: number;
  cacheReadPerM: number;
  cacheWritePerM?: number;
  outputPerM: number;
  /** Defaults to outputPerM. */
  reasoningPerM?: number;
}

const M = 1_000_000;

/** Token cost of one model call. */
export function tokenCostPerCall(t: TokenMix, p: TokenPrices): number {
  const cw = t.cacheWrite ?? 0;
  const r = t.reasoning ?? 0;
  if ([t.inputUncached, t.cacheRead, cw, t.output, r].some((x) => x < 0)) throw new RangeError('token counts must be ≥ 0');
  if (cw > 0 && p.cacheWritePerM === undefined) {
    throw new Error('cacheWrite tokens given but no cacheWritePerM price');
  }
  return (
    (t.inputUncached * p.inputPerM +
      t.cacheRead * p.cacheReadPerM +
      cw * (p.cacheWritePerM ?? 0) +
      t.output * p.outputPerM +
      r * (p.reasoningPerM ?? p.outputPerM)) /
    M
  );
}

/** Cache hit rate = cached-read input tokens ÷ all input tokens. */
export function cacheHitRate(t: TokenMix): number {
  const input = t.inputUncached + t.cacheRead + (t.cacheWrite ?? 0);
  return input > 0 ? t.cacheRead / input : 0;
}

/**
 * Prompt cost of one call if NO caching were used: every input token
 * (uncached, cache read and cache write) at the normal input price.
 * Tokenomics Foundation, "AI Tokenomics Prompt Cache Explainer" (RC1, 2026, provisional).
 */
export function uncachedEquivalentPromptCost(t: TokenMix, p: TokenPrices): number {
  return ((t.inputUncached + t.cacheRead + (t.cacheWrite ?? 0)) * p.inputPerM) / M;
}

/** Actual prompt (input-side) cost of one call: uncached + cache read + cache write. */
export function promptCost(t: TokenMix, p: TokenPrices): number {
  const cw = t.cacheWrite ?? 0;
  if (cw > 0 && p.cacheWritePerM === undefined) throw new Error('cacheWrite tokens given but no cacheWritePerM price');
  return (t.inputUncached * p.inputPerM + t.cacheRead * p.cacheReadPerM + cw * (p.cacheWritePerM ?? 0)) / M;
}

/**
 * Cache cost efficiency = 1 − actual prompt cost ÷ uncached-equivalent cost
 * (Tokenomics Foundation Cache Explainer, provisional). 0 = break-even,
 * positive = caching saves money, NEGATIVE = cache writes cost more than the
 * reads save. A high hit rate alone cannot show this. Null when there is no input.
 */
export function cacheCostEfficiency(t: TokenMix, p: TokenPrices): number | null {
  const base = uncachedEquivalentPromptCost(t, p);
  return base > 0 ? 1 - promptCost(t, p) / base : null;
}

/** One route in a model-routing mix (e.g. 70% small model, 30% frontier). */
export interface Route {
  share: number;
  tokensPerCall: TokenMix;
  prices: TokenPrices;
  label?: string;
}

export interface TaskProfile {
  /** Model calls per task — the agentic multiplier (one prompt → many calls). */
  callsPerTask: number;
  routes: Route[];
}

/** Token cost of one task across a routing mix. Shares must sum to 1. */
export function tokenCostPerTask(task: TaskProfile): number {
  if (task.callsPerTask < 0) throw new RangeError('callsPerTask must be ≥ 0');
  const shareSum = task.routes.reduce((s, r) => s + r.share, 0);
  if (Math.abs(shareSum - 1) > 1e-9) throw new Error(`route shares must sum to 1 (got ${shareSum})`);
  const perCall = task.routes.reduce((s, r) => s + r.share * tokenCostPerCall(r.tokensPerCall, r.prices), 0);
  return perCall * task.callsPerTask;
}

/**
 * Total Cost of AI (TCA) per task. Tokens are often only a minority of TCA
 * (Tokenomics Foundation suggests ~10–25%; provisional). Give EITHER the
 * other cost components explicitly (preferred) OR a token share of TCA.
 */
export type TcaInput =
  | { mode: 'components'; otherCostPerTask: Record<string, number> }
  | { mode: 'tokenShare'; tokenShareOfTCA: number };

export function totalCostOfAiPerTask(tokenCost: number, tca: TcaInput): number {
  if (tca.mode === 'components') {
    return tokenCost + Object.values(tca.otherCostPerTask).reduce((s, x) => s + x, 0);
  }
  const share = tca.tokenShareOfTCA;
  if (share <= 0 || share > 1) throw new RangeError('tokenShareOfTCA must be in (0, 1]');
  return tokenCost / share;
}

/**
 * Cost per successful OUTCOME: AI cost per task ÷ success rate. Failed or
 * abandoned attempts still cost money, so they are spread over successes.
 */
export function costPerOutcome(aiCostPerTask: number, successRate: number): number {
  if (successRate <= 0 || successRate > 1) throw new RangeError('successRate must be in (0, 1]');
  return aiCostPerTask / successRate;
}

/**
 * Blended cost per task when failures fall back to a human:
 * AI cost + (1 − s) × human fallback cost. Compare with the human-only baseline.
 */
export function blendedCostWithHumanFallback(aiCostPerTask: number, successRate: number, humanCostPerTask: number): number {
  if (successRate < 0 || successRate > 1) throw new RangeError('successRate must be in [0, 1]');
  return aiCostPerTask + (1 - successRate) * humanCostPerTask;
}
