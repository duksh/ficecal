/**
 * AI Use-Case Check: turns a handful of inputs into the cost ladder
 * (token → task → outcome), a comparison with the human baseline, payback,
 * and quantified next actions. Pure function — all maths comes from
 * @ficecal/engine so the UI never re-implements a formula.
 */
import {
  tokenCostPerTask,
  totalCostOfAiPerTask,
  costPerOutcome,
  blendedCostWithHumanFallback,
  cacheHitRate,
  cacheCostEfficiency,
  classifyBigT,
  forecastDemand,
  type BigTClass,
  type DemandMonth,
  type TokenMix,
  type TokenPrices,
} from '@ficecal/engine';
import { DEFAULT_CARBON, type CarbonInputs } from './carbon';

export interface UseCaseInputs {
  useCaseName: string;
  tasksPerMonth: number;
  /** Fully loaded human cost to complete one task, local currency. */
  humanCostPerTask: number;
  /** Share of tasks the AI completes correctly without human rework (0..1). */
  successRate: number;
  /** Model calls per task at each agent level (Big-T k). */
  callsPerTask: number;
  /** Agent depth (Big-T a), default 1 = no sub-agents. Total calls = callsPerTask × agentDepth. */
  agentDepth?: number;
  /** A hard stop exists (max steps, spend cap or timeout). Default true. */
  hasHardLimit?: boolean;
  /** Demand path for the Big-T forecast. */
  demand?: DemandSettings;
  /** cacheWrite is optional (older scenario files have none). */
  tokensPerCall: Required<Pick<TokenMix, 'inputUncached' | 'cacheRead' | 'output' | 'reasoning'>> & Pick<TokenMix, 'cacheWrite'>;
  /**
   * Provider prices per 1M tokens, in USD. With no cacheWritePerM, cache
   * writes are billed at the normal input price (providers with implicit
   * caching charge no write premium).
   */
  pricesUsd: Pick<TokenPrices, 'inputPerM' | 'cacheReadPerM' | 'outputPerM' | 'cacheWritePerM'>;
  /** Token share of total cost of AI, with plausible range. */
  tokenShareOfTCA: { value: number; low: number; high: number };
  /** Local currency per 1 USD. */
  fxRate: number;
  currency: string;
  /** One-off build/integration cost, local currency. */
  setupCost: number;
  /** Catalogue entry the prices came from (provider|displayName), if any. */
  priceModel?: string;
  /** Optional carbon inputs (AAPGF Layer 4). */
  carbon?: CarbonInputs;
}

export interface DemandSettings {
  growthPerMonth: number;
  priceChangePerMonth: number;
  reboundElasticity: number;
  months: number;
}

export const DEFAULT_DEMAND: DemandSettings = { growthPerMonth: 0.05, priceChangePerMonth: 0, reboundElasticity: 0, months: 12 };

/** Total model calls per task = calls per agent × agent depth. */
export const totalCalls = (i: UseCaseInputs) => i.callsPerTask * (i.agentDepth ?? 1);

export interface Range {
  value: number;
  low: number;
  high: number;
}

export interface UseCaseResult {
  tokenCostPerTask: number;
  tcaPerTask: Range;
  costPerOutcome: Range;
  blendedCostPerTask: Range;
  humanCostPerTask: number;
  monthlySaving: Range;
  paybackMonths: { value: number | null; low: number | null; high: number | null };
  cacheHitRate: number;
  /** 1 − actual prompt cost ÷ uncached-equivalent cost; null with no input tokens. */
  cacheCostEfficiency: number | null;
  /** Big-T class (Tokenomics Foundation, provisional). */
  bigT: BigTClass;
  totalCalls: number;
  /** Monthly demand path at the central token share (local currency). */
  demand: DemandMonth[];
  verdict: 'saves' | 'costs-more' | 'marginal';
  actions: Action[];
}

export interface Action {
  id: string;
  title: string;
  why: string;
  /** Change in blended cost per task, negative = cheaper. */
  deltaPerTask?: number;
}

/** Prices with the cache-write price filled in (normal input price when none is given). */
export function pricesWithWrite(p: UseCaseInputs['pricesUsd']): TokenPrices {
  return { ...p, cacheWritePerM: p.cacheWritePerM ?? p.inputPerM };
}

function tokenCostLocal(i: UseCaseInputs, mix: TokenMix = i.tokensPerCall, calls = totalCalls(i)): number {
  const usd = tokenCostPerTask({ callsPerTask: calls, routes: [{ share: 1, tokensPerCall: mix, prices: pricesWithWrite(i.pricesUsd) }] });
  return usd * i.fxRate;
}

function blendedAt(i: UseCaseInputs, tokenCost: number, share: number): number {
  const tca = totalCostOfAiPerTask(tokenCost, { mode: 'tokenShare', tokenShareOfTCA: share });
  return blendedCostWithHumanFallback(tca, i.successRate, i.humanCostPerTask);
}

const payback = (setup: number, saving: number): number | null => (saving > 0 ? setup / saving : null);

export function evaluateUseCase(i: UseCaseInputs): UseCaseResult {
  validate(i);
  const tokens = tokenCostLocal(i);
  const s = i.tokenShareOfTCA;
  // A LOWER token share means MORE non-token cost, so it gives the HIGH end of cost.
  const tca: Range = {
    value: totalCostOfAiPerTask(tokens, { mode: 'tokenShare', tokenShareOfTCA: s.value }),
    low: totalCostOfAiPerTask(tokens, { mode: 'tokenShare', tokenShareOfTCA: s.high }),
    high: totalCostOfAiPerTask(tokens, { mode: 'tokenShare', tokenShareOfTCA: s.low }),
  };
  const outcome: Range = {
    value: costPerOutcome(tca.value, i.successRate),
    low: costPerOutcome(tca.low, i.successRate),
    high: costPerOutcome(tca.high, i.successRate),
  };
  const blended: Range = {
    value: blendedAt(i, tokens, s.value),
    low: blendedAt(i, tokens, s.high),
    high: blendedAt(i, tokens, s.low),
  };
  const saving: Range = {
    value: i.tasksPerMonth * (i.humanCostPerTask - blended.value),
    low: i.tasksPerMonth * (i.humanCostPerTask - blended.high),
    high: i.tasksPerMonth * (i.humanCostPerTask - blended.low),
  };
  const verdict = saving.low > 0 ? 'saves' : saving.high < 0 ? 'costs-more' : 'marginal';

  return {
    tokenCostPerTask: tokens,
    tcaPerTask: tca,
    costPerOutcome: outcome,
    blendedCostPerTask: blended,
    humanCostPerTask: i.humanCostPerTask,
    monthlySaving: saving,
    paybackMonths: {
      value: payback(i.setupCost, saving.value),
      low: payback(i.setupCost, saving.high),
      high: payback(i.setupCost, saving.low),
    },
    cacheHitRate: cacheHitRate(i.tokensPerCall),
    cacheCostEfficiency: cacheCostEfficiency(i.tokensPerCall, pricesWithWrite(i.pricesUsd)),
    bigT: classifyBigT({ callsPerRequest: i.callsPerTask, agentDepth: i.agentDepth ?? 1, hasHardLimit: i.hasHardLimit ?? true }),
    totalCalls: totalCalls(i),
    demand: forecastDemand({
      ...(i.demand ?? DEFAULT_DEMAND),
      tasksMonth1: i.tasksPerMonth,
      tokenCostPerTask: tokens,
      otherCostPerTask: tca.value - tokens,
    }),
    verdict,
    actions: suggestActions(i, tokens, blended.value),
  };
}

function suggestActions(i: UseCaseInputs, tokens: number, blended: number): Action[] {
  const actions: Action[] = [];
  const t = i.tokensPerCall;
  // Non-token costs (platform, tools, people) are held FIXED at their baseline
  // when testing an action: saving tokens does not shrink the rest of the bill.
  const otherCost = totalCostOfAiPerTask(tokens, { mode: 'tokenShare', tokenShareOfTCA: i.tokenShareOfTCA.value }) - tokens;
  const blendedWithTokens = (newTokens: number, success = i.successRate) =>
    blendedCostWithHumanFallback(
      totalCostOfAiPerTask(newTokens, { mode: 'components', otherCostPerTask: { nonToken: otherCost } }),
      success,
      i.humanCostPerTask,
    );

  // 1. Raise cache hit rate to 80% (if below): move uncached input to cached
  //    reads. Cache writes stay as they are, so this is only offered when the
  //    uncached input is large enough to reach 80%.
  const write = t.cacheWrite ?? 0;
  const input = t.inputUncached + t.cacheRead + write;
  const hit = input > 0 ? t.cacheRead / input : 0;
  if (input > 0 && hit < 0.8 && input * 0.2 - write >= 0) {
    const mix = { ...t, cacheRead: input * 0.8, inputUncached: input * 0.2 - write };
    actions.push({
      id: 'cache',
      title: `Raise prompt-cache hit rate from ${Math.round(hit * 100)}% to 80%`,
      why: 'Cached input tokens are billed at a fraction of the normal input price. Keep stable instructions and reference text at the start of the prompt so they can be cached.',
      deltaPerTask: blendedWithTokens(tokenCostLocal(i, mix)) - blended,
    });
  }

  // 1b. Cache writes cost more than the reads save (efficiency below 0):
  //     stop caching that content, i.e. bill those writes as normal input.
  const eff = cacheCostEfficiency(t, pricesWithWrite(i.pricesUsd));
  if (write > 0 && eff !== null && eff < 0) {
    const mix = { ...t, cacheWrite: 0, inputUncached: t.inputUncached + write };
    actions.push({
      id: 'cache-write',
      title: `Your prompt cache loses money (cache cost efficiency ${Math.round(eff * 100)}%)`,
      why: 'Writing to the cache costs more than normal input, and too little is read back before it expires. Cache only content that is reused within the cache lifetime, or choose a longer lifetime if your provider offers one.',
      deltaPerTask: blendedWithTokens(tokenCostLocal(i, mix)) - blended,
    });
  }

  // 2. Reasoning tokens: halve them (e.g. lower reasoning effort for simple tasks).
  if (t.reasoning > 0) {
    const mix = { ...t, reasoning: t.reasoning / 2 };
    actions.push({
      id: 'reasoning',
      title: 'Halve hidden reasoning tokens on simple tasks',
      why: 'Reasoning ("thinking") tokens are billed like output but never shown. Routing easy tasks to a lower reasoning effort or smaller model cuts them.',
      deltaPerTask: blendedWithTokens(tokenCostLocal(i, mix)) - blended,
    });
  }

  // 3. Quality: each failed task falls back to a human.
  if (i.successRate < 0.9) {
    const target = Math.min(0.95, i.successRate + 0.05);
    actions.push({
      id: 'quality',
      title: `Improve success rate from ${Math.round(i.successRate * 100)}% to ${Math.round(target * 100)}%`,
      why: 'Every failed task still costs the AI run plus a human redo. Better retrieval, clearer instructions, or evaluations before go-live usually beat cheaper tokens.',
      deltaPerTask: blendedWithTokens(tokens, target) - blended,
    });
  }

  // 3b. Big-T: agents calling agents with no hard stop can run up any bill.
  if ((i.agentDepth ?? 1) > 1 && !(i.hasHardLimit ?? true)) {
    actions.push({
      id: 'hard-limit',
      title: 'Add a hard stop before go-live: max steps and max spend per task',
      why: 'With sub-agents and no hard stop this workload is T(∞) in Big-T terms: one stuck request can loop and run up any bill. Cap agent depth, steps and spend per task (Tokenomics Foundation, Big-T Notation, provisional).',
      deltaPerTask: -Infinity,
    });
  }

  // 4. Governance: keep a human in the loop where errors are costly (AAPGF Layer 1).
  actions.push({
    id: 'hitl',
    title: 'Keep a human review step for high-impact cases',
    why: "Tasks outside the model's capability frontier fail more often (frontier-error cost). Define which cases always go to a person before scaling up.",
  });

  // Risk actions (deltaPerTask −∞) sort first; their delta is not a saving, so drop it.
  return actions
    .sort((a, b) => (a.deltaPerTask ?? 0) - (b.deltaPerTask ?? 0))
    .slice(0, 3)
    .map((a) => (a.deltaPerTask === -Infinity ? { ...a, deltaPerTask: undefined } : a));
}

function validate(i: UseCaseInputs) {
  const problems: string[] = [];
  if (!(i.tasksPerMonth >= 0)) problems.push('tasks per month');
  if (!(i.humanCostPerTask >= 0)) problems.push('human cost per task');
  if (!(i.successRate > 0 && i.successRate <= 1)) problems.push('success rate (must be between 1% and 100%)');
  if (!(i.callsPerTask >= 0)) problems.push('model calls per task');
  if (!((i.agentDepth ?? 1) >= 1)) problems.push('agent depth (at least 1)');
  const d = i.demand ?? DEFAULT_DEMAND;
  if (!(d.months >= 1 && d.months <= 120 && d.growthPerMonth > -1 && d.priceChangePerMonth > -1 && d.reboundElasticity >= 0)) problems.push('growth forecast');
  if (!(i.fxRate > 0)) problems.push('exchange rate');
  const s = i.tokenShareOfTCA;
  if (!(s.low > 0 && s.low <= s.value && s.value <= s.high && s.high <= 1)) problems.push('token share of total AI cost');
  if (problems.length) throw new InputError(problems);
}

export class InputError extends Error {
  constructor(public fields: string[]) {
    super(`Please check: ${fields.join(', ')}`);
  }
}

/**
 * Worked example from the v2 plan §4.3: an AI agent answering bank customer
 * support tickets. Prices are ILLUSTRATIVE, not a quote from any provider.
 */
export const EXAMPLE_INPUTS: UseCaseInputs = {
  useCaseName: 'Customer support ticket',
  tasksPerMonth: 20_000,
  humanCostPerTask: 95,
  successRate: 0.85,
  callsPerTask: 6,
  agentDepth: 1,
  hasHardLimit: true,
  demand: DEFAULT_DEMAND,
  tokensPerCall: { inputUncached: 1200, cacheRead: 1800, output: 400, reasoning: 800 },
  pricesUsd: { inputPerM: 3, cacheReadPerM: 0.3, cacheWritePerM: 3.75, outputPerM: 15 },
  tokenShareOfTCA: { value: 0.2, low: 0.1, high: 0.25 },
  fxRate: 46,
  currency: 'MUR',
  setupCost: 500_000,
  carbon: DEFAULT_CARBON,
};
