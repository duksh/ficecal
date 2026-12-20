/**
 * Agent-based scale simulation of FiceCal v2's engine.
 *
 * Each agent is one organisation that uses AI and follows FiceCal's rules.
 * The agents differ (size, agent depth, guardrails, rebound elasticity,
 * caching, commitments, how they measure value) and they influence each
 * other through a peer network: they copy guardrails after a neighbour's
 * runaway incident, and copy measurement habits after a neighbour books value.
 *
 * Every money number comes from FiceCal's own engine functions
 * (tokenCostPerTask, classifyBigT, forecastDemand, evaluateCommitment,
 * cacheCostEfficiency, summariseClaims). The behaviour parameters below are
 * ILLUSTRATIVE ASSUMPTIONS for a what-if study, not measured facts. They are
 * all in ASSUMPTIONS so they can be challenged and changed.
 *
 * Run:  npx vite-node simulations/scale/run-population.ts [N ...]
 */
import {
  cacheCostEfficiency,
  callsPerRequestTotal,
  classifyBigT,
  evaluateCommitment,
  forecastDemand,
  seededRandom,
  summariseClaims,
  tokenCostPerTask,
  type BigTClass,
  type TokenMix,
  type TokenPrices,
  type ValueClaimInput,
} from '../../packages/engine/src/index';
import prices from '../../packages/data/model-prices.json';

export const ASSUMPTIONS = {
  months: 24,
  /** Market-wide token price change per month (shared by all agents). */
  priceChangePerMonth: -0.02,
  /** Organic growth per month: normal(mean, sd), clipped to [-5 %, +12 %]. */
  growthMean: 0.03,
  growthSd: 0.02,
  /** Tasks in month 1: lognormal, median and log-sd (heavy tail of big users). */
  tasksMedian: 20_000,
  tasksLogSd: 1.6,
  /** Rebound elasticity: lognormal with this median and log-sd. */
  elasticityMedian: 0.6,
  elasticityLogSd: 0.7,
  /** Agent depth draw and share of multi-agent workloads with a hard stop at the start. */
  agentDepths: [1, 1, 1, 1, 2, 2, 3, 4],
  hardLimitShareAtStart: 0.6,
  /** Runaway (T(∞)) incident chance per agent per month, and size in task-equivalents (Pareto). */
  incidentProbPerMonth: 0.01,
  incidentParetoMin: 2_000,
  incidentParetoAlpha: 1.1,
  /** Provider rate limits cap one incident at this many months of normal tasks. */
  incidentCapMonthsOfTasks: 3,
  /** Peer network: each agent watches this many random peers. */
  peers: 6,
  /** Chance a peer adds a hard stop after seeing a runaway incident. */
  guardrailContagion: 0.25,
  /** Chance per month an agent adds a hard stop on its own. */
  guardrailBaseRate: 0.01,
  /** Share of agents holding an AI commitment, its coverage target and discount. */
  commitShare: 0.5,
  commitCoverage: 0.8,
  commitDiscount: 0.3,
  /** Value claims: one per quarter. Starting provenance mix and peer imitation. */
  measuredShareAtStart: 0.15,
  sampledShareAtStart: 0.25,
  imitateMeasurement: 0.15,
  namesDestination: 0.6,
  attested: 0.5,
  /** Value of one AI task (money saved), lognormal median and log-sd. */
  valuePerTaskMedian: 0.6,
  valuePerTaskLogSd: 0.8,
  /** Optional one-off price step, e.g. a new model generation: from `month` on, prices × factor. */
  priceShock: null as null | { month: number; factor: number },
  /** If set, every agent gets this rebound elasticity (e.g. 0 = FiceCal's default). */
  fixedElasticity: null as null | number,
};
export type Assumptions = typeof ASSUMPTIONS;
type A = Assumptions;

interface PriceEntry { modelId: string | null; inputPerM: number; cacheReadPerM: number; cacheWritePerM: number | null; outputPerM: number }
const byId = (id: string): TokenPrices => {
  const e = (prices.entries as PriceEntry[]).find((x) => x.modelId === id);
  if (!e) throw new Error(`price for ${id} not found in packages/data/model-prices.json`);
  return { inputPerM: e.inputPerM, cacheReadPerM: e.cacheReadPerM, outputPerM: e.outputPerM, ...(e.cacheWritePerM !== null ? { cacheWritePerM: e.cacheWritePerM } : {}) };
};
const ROUTES = { frontier: byId('claude-opus-5-5'), mid: byId('claude-sonnet-5-5'), small: byId('claude-haiku-5-5') };

interface Agent {
  tasks1: number;
  growth: number;
  elasticity: number;
  callsPerRequest: number;
  agentDepth: number;
  hasHardLimit: boolean;
  mix: TokenMix;
  routeShares: [number, number, number];
  tokenCostPerTask: number;
  cacheEfficiency: number | null;
  commits: boolean;
  commitment: number;
  provenance: 'measured' | 'sampled' | 'estimated';
  valuePerTask: number;
  peers: number[];
  path: { tasks: number; tokenSpend: number }[];
}

function normal(r: () => number) {
  const u = Math.max(r(), 1e-12), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const logNormal = (r: () => number, median: number, sd: number) => median * Math.exp(sd * normal(r));
const pick = <T>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)]!;

function makeAgent(r: () => number, N: number, a: A): Agent {
  const agentDepth = pick(r, a.agentDepths);
  const callsPerRequest = 1 + Math.floor(r() * 5);
  const input = Math.round(2_000 + r() * 18_000);
  const hit = r() * 0.85;
  // Reads per cache write: some agents rewrite their cache far more than they reuse it.
  const readsPerWrite = logNormal(r, 3, 1.2);
  const cacheRead = Math.round(input * hit);
  const cacheWrite = Math.min(input - cacheRead, Math.round(cacheRead / readsPerWrite));
  const mix: TokenMix = { inputUncached: input - cacheRead - cacheWrite, cacheRead, cacheWrite, output: Math.round(200 + r() * 1_800) };
  const f = r(), m = r() * (1 - f);
  const routeShares: [number, number, number] = [f, m, 1 - f - m];
  const task = {
    callsPerTask: callsPerRequestTotal({ callsPerRequest, agentDepth }),
    routes: [
      { share: routeShares[0], tokensPerCall: mix, prices: ROUTES.frontier },
      { share: routeShares[1], tokensPerCall: mix, prices: ROUTES.mid },
      { share: routeShares[2], tokensPerCall: mix, prices: ROUTES.small },
    ],
  };
  const peers = Array.from({ length: Math.min(a.peers, N - 1) }, () => Math.floor(r() * N));
  const p = r();
  return {
    tasks1: logNormal(r, a.tasksMedian, a.tasksLogSd),
    growth: Math.min(0.12, Math.max(-0.05, a.growthMean + a.growthSd * normal(r))),
    // Always draw, so scenarios share the same random agents (paired comparison).
    elasticity: ((e) => a.fixedElasticity ?? e)(logNormal(r, a.elasticityMedian, a.elasticityLogSd)),
    callsPerRequest,
    agentDepth,
    hasHardLimit: agentDepth === 1 || r() < a.hardLimitShareAtStart,
    mix,
    routeShares,
    tokenCostPerTask: tokenCostPerTask(task),
    // Cost efficiency on the mid route, the one most agents use most.
    cacheEfficiency: cacheCostEfficiency(mix, ROUTES.mid),
    commits: r() < a.commitShare,
    commitment: 0,
    provenance: p < a.measuredShareAtStart ? 'measured' : p < a.measuredShareAtStart + a.sampledShareAtStart ? 'sampled' : 'estimated',
    valuePerTask: logNormal(r, a.valuePerTaskMedian, a.valuePerTaskLogSd),
    peers,
    path: [],
  };
}

export interface MonthStats {
  month: number;
  tasks: number;
  tokenSpend: number;
  incidentSpend: number;
  incidents: number;
  unboundedShare: number;
  commitWaste: number;
  commitSavings: number;
  belowBreakEven: number;
  measuredShare: number;
}

export interface RunResult {
  N: number;
  seed: number;
  months: MonthStats[];
  /** Spend share of the top 1 % of agents in month 24 (incidents included). */
  top1PctShare: number;
  /** Share of month-24 normal spend from agents whose rebound elasticity is above 1. */
  highElasticityShareM1: number;
  highElasticityShareM24: number;
  /** Aggregate token spend month 24 ÷ month 1, normal use only. */
  spendRatio: number;
  /** Same ratio if every agent had the population-mean elasticity. */
  spendRatioAtMeanElasticity: number;
  incidentsTotal: number;
  /** Largest single incident ÷ that month's normal spend across all agents. */
  largestIncidentVsMonth: number;
  /** Share of agents whose cache writes cost more than reads save (efficiency < 0). */
  negativeCacheEfficiencyShare: number;
  /** ... of those, share that still show a cache hit rate of 50 % or more. */
  negativeButHighHitShare: number;
  realisationPortfolio: number | null;
  realisationMedianAgent: number | null;
  classMixStart: Record<string, number>;
  classMixEnd: Record<string, number>;
  msPerAgentMonth: number;
}

export function runPopulation(N: number, seed: number, a: A = ASSUMPTIONS): RunResult {
  const t0 = performance.now();
  const r = seededRandom(seed);
  const agents = Array.from({ length: N }, () => makeAgent(r, N, a));
  const watchers: number[][] = Array.from({ length: N }, () => []);
  agents.forEach((ag, i) => ag.peers.forEach((p) => watchers[p]!.push(i)));

  const classMix = () => {
    const out: Record<string, number> = {};
    for (const ag of agents) {
      const c: BigTClass = classifyBigT({ callsPerRequest: ag.callsPerRequest, agentDepth: ag.agentDepth, hasHardLimit: ag.hasHardLimit });
      out[c] = (out[c] ?? 0) + 1 / N;
    }
    return out;
  };
  const classMixStart = classMix();

  // Demand paths from FiceCal's own Jevons forecast, per agent.
  let meanElasticity = 0;
  for (const ag of agents) {
    ag.path = forecastDemand({ tasksMonth1: ag.tasks1, tokenCostPerTask: ag.tokenCostPerTask, otherCostPerTask: 0, growthPerMonth: ag.growth, priceChangePerMonth: a.priceChangePerMonth, reboundElasticity: ag.elasticity, months: a.months })
      .map((m) => {
        // A price step multiplies price by f; FiceCal's demand curve then gives tasks × f^−ε.
        const f = a.priceShock && m.month >= a.priceShock.month ? a.priceShock.factor : 1;
        return { tasks: m.tasks * f ** -ag.elasticity, tokenSpend: m.tokenSpend * f ** (1 - ag.elasticity) };
      });
    meanElasticity += ag.elasticity / N;
  }

  const months: MonthStats[] = [];
  const claimsByAgent: ValueClaimInput[][] = agents.map(() => []);
  let incidentsTotal = 0;
  let largestIncidentVsMonth = 0;
  const spendM24 = new Float64Array(N);

  for (let m = 0; m < a.months; m++) {
    let tasks = 0, tokenSpend = 0, incidentSpend = 0, incidents = 0, waste = 0, savings = 0, below = 0, committed = 0;
    let largestIncident = 0;
    const newGuardrails = new Set<number>();
    for (let i = 0; i < N; i++) {
      const ag = agents[i]!;
      const p = ag.path[m]!;
      tasks += p.tasks;
      tokenSpend += p.tokenSpend;
      let spend = p.tokenSpend;

      // Runaway loops only happen where FiceCal would classify the workload as T(∞).
      const cls = classifyBigT({ callsPerRequest: ag.callsPerRequest, agentDepth: ag.agentDepth, hasHardLimit: ag.hasHardLimit });
      if (cls === 'T(∞)' && r() < a.incidentProbPerMonth) {
        const size = Math.min(a.incidentParetoMin / Math.pow(1 - r(), 1 / a.incidentParetoAlpha), p.tasks * a.incidentCapMonthsOfTasks);
        const cost = size * (p.tokenSpend / p.tasks);
        incidentSpend += cost;
        spend += cost;
        incidents++;
        largestIncident = Math.max(largestIncident, cost);
        ag.hasHardLimit = true;
        for (const w of watchers[i]!) if (r() < a.guardrailContagion) newGuardrails.add(w);
      } else if (!ag.hasHardLimit && r() < a.guardrailBaseRate) newGuardrails.add(i);

      // Commitments: sized on trailing spend at month 1 and renewed at month 13.
      if (ag.commits) {
        if (m === 0 || m === 12) ag.commitment = a.commitCoverage * (m === 0 ? p.tokenSpend : ag.path[m - 1]!.tokenSpend);
        const c = evaluateCommitment({ onDemandUsage: p.tokenSpend, commitment: ag.commitment, discountRate: a.commitDiscount });
        waste += c.wastedCommitment;
        savings += c.savings;
        committed++;
        if (c.utilisation < c.breakEvenUtilisation) below++;
      }

      // One value claim per quarter, judged by FiceCal's Booked rule.
      if (m % 3 === 2) {
        const hops = 1 + Math.floor(r() * 4);
        const quarterTasks = ag.path[m]!.tasks + ag.path[m - 1]!.tasks + ag.path[m - 2]!.tasks;
        const net = ag.valuePerTask * quarterTasks;
        claimsByAgent[i]!.push({
          name: `q${(m + 1) / 3}`, categoryId: 'cost-avoidance', unit: 'USD',
          grossChangePerUnit: ag.valuePerTask, volume: quarterTasks, provenance: ag.provenance,
          qualityFloor: 'accepted by reviewer', missedFloor: net * 0.1 * r(), costCreated: net * 0.1 * r(), harmFromMisses: 0,
          conversionRate: 1, conversionHops: hops, estimatedHops: Math.floor(r() * (hops + 1)),
          destination: r() < a.namesDestination ? 'spend-avoided' : 'none',
          attestor: r() < a.attested ? 'finance' : '', attestedOn: '2027-01-15',
        });
        const last = summariseClaims([claimsByAgent[i]!.at(-1)!]);
        if (last.claims[0]!.status === 'Booked')
          for (const w of watchers[i]!) if (agents[w]!.provenance === 'estimated' && r() < a.imitateMeasurement) agents[w]!.provenance = 'sampled';
      }
      if (m === a.months - 1) spendM24[i] = spend;
    }
    for (const g of newGuardrails) agents[g]!.hasHardLimit = true;
    incidentsTotal += incidents;
    largestIncidentVsMonth = Math.max(largestIncidentVsMonth, largestIncident / tokenSpend);
    const unbounded = agents.filter((ag) => ag.agentDepth > 1 && !ag.hasHardLimit).length / N;
    months.push({
      month: m + 1, tasks, tokenSpend, incidentSpend, incidents, unboundedShare: unbounded,
      commitWaste: waste, commitSavings: savings, belowBreakEven: committed ? below / committed : 0,
      measuredShare: agents.filter((ag) => ag.provenance !== 'estimated').length / N,
    });
  }

  const sorted = [...spendM24].sort((x, y) => y - x);
  const totalM24 = sorted.reduce((s, x) => s + x, 0);
  const topK = Math.max(1, Math.floor(N * 0.01));
  const highShare = (m: number) => {
    let hi = 0, all = 0;
    for (const ag of agents) { all += ag.path[m]!.tokenSpend; if (ag.elasticity > 1) hi += ag.path[m]!.tokenSpend; }
    return hi / all;
  };
  let meanRatioNum = 0, meanRatioDen = 0;
  for (const ag of agents) {
    const pf = (1 + a.priceChangePerMonth) ** (a.months - 1);
    meanRatioDen += ag.path[0]!.tokenSpend;
    const f = a.priceShock && a.months >= a.priceShock.month ? a.priceShock.factor : 1;
    meanRatioNum += ag.path[0]!.tokenSpend * (1 + ag.growth) ** (a.months - 1) * (pf * f) ** (1 - meanElasticity);
  }
  const neg = agents.filter((ag) => ag.cacheEfficiency !== null && ag.cacheEfficiency < 0);
  const hitRate = (t: TokenMix) => t.cacheRead / (t.inputUncached + t.cacheRead + (t.cacheWrite ?? 0));
  const all = summariseClaims(claimsByAgent.flat());
  const perAgent = claimsByAgent.map((c) => summariseClaims(c).realisation).filter((x): x is number => x !== null).sort((x, y) => x - y);

  return {
    N, seed, months,
    top1PctShare: sorted.slice(0, topK).reduce((s, x) => s + x, 0) / totalM24,
    highElasticityShareM1: highShare(0),
    highElasticityShareM24: highShare(a.months - 1),
    spendRatio: months.at(-1)!.tokenSpend / months[0]!.tokenSpend,
    spendRatioAtMeanElasticity: meanRatioNum / meanRatioDen,
    incidentsTotal,
    largestIncidentVsMonth,
    negativeCacheEfficiencyShare: neg.length / N,
    negativeButHighHitShare: neg.length ? neg.filter((ag) => hitRate(ag.mix) >= 0.5).length / neg.length : 0,
    realisationPortfolio: all.realisation,
    realisationMedianAgent: perAgent.length ? perAgent[Math.floor(perAgent.length / 2)]! : null,
    classMixStart,
    classMixEnd: classMix(),
    msPerAgentMonth: (performance.now() - t0) / (N * a.months),
  };
}
