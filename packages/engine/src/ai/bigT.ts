/**
 * Big-T Notation: how AI token use grows with usage.
 * Source: Neff, D. (2026). "Big-T Notation: A Framework for Token Efficiency"
 * and the "Big-T Notation" explainer, Tokenomics Foundation (provisional).
 * Big-T is a shared vocabulary, "not a formal mathematical system" (paper).
 *
 *   n = requests (tasks), k = model calls per request, a = agent depth.
 *
 * FiceCal classifies a workload from k, a and whether it has a hard stop.
 * T(1) and T(log n) are design targets (aggressive caching / filtered
 * retrieval), so they are shown as rungs to aim for, not inferred.
 */

export type BigTClass = 'T(1)' | 'T(log n)' | 'T(n)' | 'T(n·k)' | 'T(n·k·a)' | 'T(∞)';

export interface BigTRung {
  cls: BigTClass;
  name: string;
  /** Plain-language meaning. */
  meaning: string;
  /** The Foundation's suggested fix or design move for this rung. */
  fix: string;
}

/** The ladder, cheapest growth first (Tokenomics Foundation, provisional). */
export const BIG_T_LADDER: BigTRung[] = [
  { cls: 'T(1)', name: 'Constant', meaning: 'Token use hardly grows with usage: answers come from a cache or are precomputed.', fix: 'Cache and precompute aggressively.' },
  { cls: 'T(log n)', name: 'Sublinear', meaning: 'Only a small, filtered slice of the data reaches the model, so growth is slow.', fix: 'Filter retrieval so the model sees only what it needs.' },
  { cls: 'T(n)', name: 'Linear', meaning: 'One model call per request: twice the requests, twice the tokens.', fix: 'Right-size the model and keep prompts tight.' },
  { cls: 'T(n·k)', name: 'Multiplicative', meaning: 'Each request triggers several model calls (tools, checks, retries).', fix: 'Compose tool pipelines; instrument for hidden k.' },
  { cls: 'T(n·k·a)', name: 'Agent-multiplicative', meaning: 'Agents call agents: calls multiply at every level of depth.', fix: 'Bound agent depth; add circuit breakers and budgets.' },
  { cls: 'T(∞)', name: 'Unbounded', meaning: 'Loops with no hard stop: a single request can run up any bill.', fix: 'Hard termination conditions and circuit breakers. Always.' },
];

export interface BigTProfile {
  /** Model calls per request at each agent level (k ≥ 0). */
  callsPerRequest: number;
  /** Agent depth (a ≥ 1); 1 = a single agent with no sub-agents. */
  agentDepth: number;
  /** True when a hard stop exists: max steps, max spend per task, or a timeout. */
  hasHardLimit: boolean;
}

export function classifyBigT(p: BigTProfile): BigTClass {
  if (!(p.callsPerRequest >= 0) || !(p.agentDepth >= 1)) throw new RangeError('calls must be ≥ 0 and agent depth ≥ 1');
  if (p.agentDepth > 1 && !p.hasHardLimit) return 'T(∞)';
  if (p.agentDepth > 1) return 'T(n·k·a)';
  if (p.callsPerRequest > 1) return 'T(n·k)';
  return 'T(n)';
}

/** Total model calls per request = k × a. */
export const callsPerRequestTotal = (p: Pick<BigTProfile, 'callsPerRequest' | 'agentDepth'>) => p.callsPerRequest * p.agentDepth;

export interface DemandInputs {
  /** Requests (tasks) in month 1. */
  tasksMonth1: number;
  /** Token cost per task in month 1. */
  tokenCostPerTask: number;
  /** Non-token AI cost per task (platform, tools, people), held fixed. */
  otherCostPerTask: number;
  /** Organic usage growth per month, e.g. 0.05 = +5 %/month. */
  growthPerMonth: number;
  /** Token price change per month, e.g. −0.02 = prices fall 2 %/month. */
  priceChangePerMonth: number;
  /**
   * Rebound (Jevons) elasticity: how much extra use follows cheaper tokens.
   * 0 = none; 1 = spend on tokens stays flat as prices fall; > 1 = spend RISES.
   */
  reboundElasticity: number;
  months: number;
}

export interface DemandMonth {
  month: number;
  tasks: number;
  tokenSpend: number;
  totalAiCost: number;
}

/**
 * Monthly demand path:
 *   price factor_m  = (1 + priceChange)^(m−1)
 *   tasks_m         = tasks_1 · (1 + growth)^(m−1) · price factor_m^(−elasticity)
 *   token spend_m   = tasks_m · token cost per task · price factor_m
 *   total AI cost_m = token spend_m + tasks_m · other cost per task
 * The rebound term is a constant-elasticity demand curve, a standard way to
 * model the Jevons effect; FiceCal's default elasticity is 0 (no rebound).
 */
export function forecastDemand(d: DemandInputs): DemandMonth[] {
  if (!(d.months >= 1 && d.months <= 120)) throw new RangeError('months must be 1–120');
  if (!(d.growthPerMonth > -1) || !(d.priceChangePerMonth > -1)) throw new RangeError('monthly changes must be above −100 %');
  if (!(d.reboundElasticity >= 0)) throw new RangeError('rebound elasticity must be ≥ 0');
  const out: DemandMonth[] = [];
  for (let m = 1; m <= Math.floor(d.months); m++) {
    const pf = (1 + d.priceChangePerMonth) ** (m - 1);
    const tasks = d.tasksMonth1 * (1 + d.growthPerMonth) ** (m - 1) * pf ** -d.reboundElasticity;
    const tokenSpend = tasks * d.tokenCostPerTask * pf;
    out.push({ month: m, tasks, tokenSpend, totalAiCost: tokenSpend + tasks * d.otherCostPerTask });
  }
  return out;
}
