/**
 * 1. Sweep population sizes (10 → 100,000 agents) with several seeds each.
 * 2. Compare what-if scenarios at 10,000 agents, with the same seeds (paired).
 * Prints a summary and writes simulations/results/population.json.
 *
 * Run:  npx vite-node simulations/scale/run-population.ts [N ...]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { ASSUMPTIONS, runPopulation, type Assumptions, type RunResult } from './population';

const sizes = process.argv.slice(2).filter((x) => /^\d+$/.test(x)).map(Number);
const Ns = sizes.length ? sizes : [10, 100, 1_000, 10_000, 100_000];
const seedsFor = (N: number) => (N <= 1_000 ? 30 : N <= 10_000 ? 10 : 3);
const SEED0 = 20261220;

const q = (rs: RunResult[], f: (x: RunResult) => number) => {
  const v = rs.map(f).filter(Number.isFinite).sort((x, y) => x - y);
  if (!v.length) return 'n/a';
  return `${v[0]!.toFixed(3)} / ${v[Math.floor(v.length / 2)]!.toFixed(3)} / ${v.at(-1)!.toFixed(3)}`;
};
const incidentShare = (x: RunResult) => x.months.reduce((s, m) => s + m.incidentSpend, 0) / x.months.reduce((s, m) => s + m.tokenSpend, 0);
const waste = (x: RunResult, m: number) => x.months[m]!.commitWaste / x.months[m]!.tokenSpend;

function summary(label: string, rs: RunResult[]) {
  console.log(`${label} (${rs.length} seeds) min / median / max`);
  console.log(`  spend m24 ÷ m1           ${q(rs, (x) => x.spendRatio)}   if all had mean ε: ${q(rs, (x) => x.spendRatioAtMeanElasticity)}`);
  console.log(`  ε>1 share of spend m1    ${q(rs, (x) => x.highElasticityShareM1)}   m24: ${q(rs, (x) => x.highElasticityShareM24)}`);
  console.log(`  top 1 % share of spend   ${q(rs, (x) => x.top1PctShare)}`);
  console.log(`  runaway incidents        ${q(rs, (x) => x.incidentsTotal)}   incident share of spend ${q(rs, incidentShare)}`);
  console.log(`  T(∞) share m1 → m24      ${q(rs, (x) => x.months[0]!.unboundedShare)} → ${q(rs, (x) => x.months.at(-1)!.unboundedShare)}`);
  console.log(`  commit waste ÷ spend     m12 ${q(rs, (x) => waste(x, 11))}   m24 ${q(rs, (x) => waste(x, 23))}   committed agents below break-even m24 ${q(rs, (x) => x.months[23]!.belowBreakEven)}`);
  console.log(`  cache efficiency < 0     ${q(rs, (x) => x.negativeCacheEfficiencyShare)}`);
  console.log(`  realisation portfolio    ${q(rs, (x) => x.realisationPortfolio ?? NaN)}   median agent ${q(rs, (x) => x.realisationMedianAgent ?? NaN)}`);
  console.log(`  measured/sampled share   ${q(rs, (x) => x.months[0]!.measuredShare)} → ${q(rs, (x) => x.months.at(-1)!.measuredShare)}`);
  console.log(`  ms per agent-month       ${q(rs, (x) => x.msPerAgentMonth)}`);
}

const sweep: RunResult[] = [];
for (const N of Ns) {
  const rs = Array.from({ length: seedsFor(N) }, (_, s) => runPopulation(N, SEED0 + s));
  sweep.push(...rs);
  summary(`SWEEP N=${N}`, rs);
}

const SCENARIOS: Record<string, Partial<Assumptions>> = {
  base: {},
  'FiceCal default: no rebound (ε = 0)': { fixedElasticity: 0 },
  'price cut −50 % at month 7 (new model generation)': { priceShock: { month: 7, factor: 0.5 } },
  'price cut −50 % at month 7, no rebound': { priceShock: { month: 7, factor: 0.5 }, fixedElasticity: 0 },
  'no peer learning (guardrails, measurement)': { guardrailContagion: 0, imitateMeasurement: 0 },
  'flat prices (no deflation)': { priceChangePerMonth: 0 },
};
const scenarioN = 10_000;
const scenarios: Record<string, RunResult[]> = {};
for (const [name, patch] of Object.entries(SCENARIOS)) {
  const rs = Array.from({ length: 5 }, (_, s) => runPopulation(scenarioN, SEED0 + s, { ...ASSUMPTIONS, ...patch }));
  scenarios[name] = rs;
  summary(`SCENARIO "${name}" N=${scenarioN}`, rs);
}

mkdirSync('simulations/results', { recursive: true });
const slim = (x: RunResult) => ({ ...x, months: x.N >= 100_000 ? undefined : x.months });
writeFileSync(
  'simulations/results/population.json',
  JSON.stringify({ assumptions: ASSUMPTIONS, scenarios: SCENARIOS, sweep: sweep.map(slim), scenarioRuns: Object.fromEntries(Object.entries(scenarios).map(([k, v]) => [k, v.map(slim)])) }),
);
console.log('wrote simulations/results/population.json');
