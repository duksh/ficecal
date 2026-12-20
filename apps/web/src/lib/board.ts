/**
 * Board pack (AAPGF Layer 5, executive accountability): one page that answers the CFO's question
 * "Is AI delivering value we can book, and are its risks controlled?"
 *
 * It only reads saved, sealed scenario files (or the worked examples) and re-runs the same engine as the
 * other screens. No new formulas: every number is traceable to a screen, and every status to a stated rule.
 */
import { analyseVest, summariseClaims, VEST_VERSION, type ClaimsSummary, type VestReport, type VestTables } from '@ficecal/engine';
import { SAMPLE_FILES, emptyTables, readVestCsv } from './vest';
import { canonicalJson, sealScenario, sha256Hex, verifyScenario, ENGINE_VERSION, SCENARIO_SCHEMA_VERSION, type EvidenceLevel, type ScenarioEnvelope } from '@ficecal/engine';
import { EXAMPLE_INPUTS, evaluateUseCase, type UseCaseInputs, type UseCaseResult } from './useCase';
import { TABLE2_INPUTS, evaluateInvestment, type InvestmentInputs, type InvestmentResult, type OptionResult } from './investment';
import { evaluateCarbon, findRegion, REGION_DATA, type CarbonResult } from './carbon';

/* --------------------------------------------------------------- scenarios -- */

export type ScreenId = 'ai-use-case-check' | 'investment-case' | 'vest-evidence';

export interface LoadedScenario {
  name: string;
  screen: ScreenId;
  envelope: ScenarioEnvelope<Record<string, unknown>>;
  verified: boolean;
  example: boolean;
}

/** Read one saved file. Throws a readable error if it is not a FiceCal scenario the board pack can use. */
export async function readScenario(name: string, text: string): Promise<LoadedScenario> {
  let s: ScenarioEnvelope<Record<string, unknown>>;
  try {
    s = JSON.parse(text);
  } catch {
    throw new Error('This file is not JSON.');
  }
  const screen = s?.inputs?.screen;
  if (screen !== 'ai-use-case-check' && screen !== 'investment-case' && screen !== 'vest-evidence')
    throw new Error('This is not a file saved from the AI Use-Case Check, the Investment Case or the Evidence screen.');
  if (typeof s.createdAt !== 'string' || typeof s.title !== 'string') throw new Error('This scenario file is incomplete.');
  return { name, screen, envelope: s, verified: await verifyScenario(s), example: false };
}

/** The worked examples, sealed with a fixed date so their fingerprints never change. */
export async function exampleScenarios(): Promise<LoadedScenario[]> {
  const base = { schemaVersion: SCENARIO_SCHEMA_VERSION, engineVersion: ENGINE_VERSION };
  const uc = await sealScenario<Record<string, unknown>>({
    ...base, title: `AI Use-Case Check: ${EXAMPLE_INPUTS.useCaseName} (example)`, createdAt: '2026-12-19T09:00:00.000Z',
    currency: EXAMPLE_INPUTS.currency, inputs: { screen: 'ai-use-case-check', ...EXAMPLE_INPUTS },
  });
  const inv = await sealScenario<Record<string, unknown>>({
    ...base, title: 'Investment Case: proposal Table 2 (example)', createdAt: '2026-12-19T09:05:00.000Z',
    currency: TABLE2_INPUTS.currency, inputs: { screen: 'investment-case', realisation: 1, ...TABLE2_INPUTS },
  });
  const ev = await sealScenario<Record<string, unknown>>({
    ...base, title: 'Evidence (VEST 0.3): support-assistant, January 2026 (example)', createdAt: '2026-12-19T09:10:00.000Z',
    currency: 'USD', inputs: evidenceInputs(sampleTables()),
  });
  return [
    { name: 'Example use case', screen: 'ai-use-case-check', envelope: uc, verified: true, example: true },
    { name: 'Example investment case', screen: 'investment-case', envelope: inv, verified: true, example: true },
    { name: 'Example evidence', screen: 'vest-evidence', envelope: ev, verified: true, example: true },
  ];
}

/** The scenario inputs of a sealed evidence file: the five VEST tables as loaded. */
export const evidenceInputs = (tables: VestTables): Record<string, unknown> => ({ screen: 'vest-evidence', vestVersion: VEST_VERSION, tables });

function sampleTables(): VestTables {
  const t = emptyTables();
  for (const f of SAMPLE_FILES) {
    const r = readVestCsv(f.text);
    (t[r.table] as unknown[]).push(...r.rows);
  }
  return t;
}

/** The newest VERIFIED scenario of each kind: a file that fails its fingerprint never feeds the board figures. */
export function latest(all: LoadedScenario[], screen: ScreenId): LoadedScenario | null {
  return all.filter((s) => s.screen === screen && s.verified).sort((a, b) => b.envelope.createdAt.localeCompare(a.envelope.createdAt))[0] ?? null;
}

/* --------------------------------------------------------------- audit log -- */

export interface AuditEntry {
  title: string;
  createdAt: string;
  hash: string;
  verified: boolean;
  example: boolean;
  /** 'first': no earlier version named; 'linked': its previous version is in this pack; 'gap': it names a version that is missing. */
  link: 'first' | 'linked' | 'gap';
  /** Running chain value after this entry: SHA-256(previous chain value + this file's fingerprint). */
  chain: string;
}

export const CHAIN_SEED = 'ficecal-board-pack-v1';

/**
 * A hash chain over every scenario version in the pack, oldest first. Changing, removing or reordering any
 * version changes the final value (the pack fingerprint), so a board can tell that the evidence is the same as reviewed.
 */
export async function auditChain(all: LoadedScenario[]): Promise<{ entries: AuditEntry[]; head: string }> {
  const sorted = [...all].sort((a, b) => a.envelope.createdAt.localeCompare(b.envelope.createdAt) || (a.envelope.hash ?? '').localeCompare(b.envelope.hash ?? ''));
  const hashes = new Set(sorted.map((s) => s.envelope.hash));
  let chain = await sha256Hex(CHAIN_SEED);
  const entries: AuditEntry[] = [];
  for (const s of sorted) {
    const hash = s.envelope.hash ?? (await sha256Hex(canonicalJson(s.envelope)));
    chain = await sha256Hex(chain + hash);
    const prev = s.envelope.previousHash;
    entries.push({
      title: s.envelope.title, createdAt: s.envelope.createdAt, hash, verified: s.verified, example: s.example,
      link: !prev ? 'first' : hashes.has(prev) ? 'linked' : 'gap', chain,
    });
  }
  return { entries, head: chain };
}

/* ------------------------------------------------------------ board policy -- */

export interface BoardPolicy {
  /** The longest payback the board accepts, in months. */
  paybackMonths: number;
  /** Optional carbon budget for this workload, kg CO2e per month. */
  carbonKgPerMonth: number | null;
  /** Which workforce option is being proposed. */
  option: 'a' | 'b';
  /** Layer 1 controls the sponsor attests are in place. */
  controls: Record<ControlId, boolean>;
}

export type ControlId = 'autonomy' | 'escalation' | 'bias';
export const CONTROLS: { id: ControlId; label: string }[] = [
  { id: 'autonomy', label: 'Autonomy level set, with a named human reviewer for high-impact cases' },
  { id: 'escalation', label: 'Escalation path to a person tested before go-live' },
  { id: 'bias', label: 'Bias and fairness risk assessed (Mauritius FAIR Guidelines)' },
];

export const DEFAULT_POLICY: BoardPolicy = {
  paybackMonths: 24,
  carbonKgPerMonth: null,
  option: 'b',
  controls: { autonomy: false, escalation: false, bias: false },
};

/* ---------------------------------------------------------------- the pack -- */

/** holds: true across the whole stated range. depends: true for part of it. fails: false across it. */
export type Status = 'holds' | 'depends' | 'fails' | 'not-measured' | 'no-target';

export const STATUS_TEXT: Record<Status, string> = {
  holds: 'Holds',
  depends: 'Depends on assumptions',
  fails: 'Does not hold',
  'not-measured': 'Not measured',
  'no-target': 'Measured, no target',
};

export interface LayerStatus {
  id: 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
  name: string;
  question: string;
  kpi: string;
  status: Status;
  /** The rule that set the status, in one line. */
  rule: string;
}

export interface AssumptionRow {
  label: string;
  value: string;
  evidence: EvidenceLevel;
  source?: string;
}

export interface BoardPack {
  useCase: { inputs: UseCaseInputs; result: UseCaseResult; carbon: CarbonResult | null; title: string } | null;
  investment: { inputs: InvestmentInputs; result: InvestmentResult; chosen: OptionResult; title: string } | null;
  layers: LayerStatus[];
  /** What a naive FinOps report would show vs what can be booked after workforce costs, rework and realisation. */
  value: { reported: number; booked: number; currency: string; unit: string; realisation: number; years: number } | null;
  /** Measured evidence from a sealed VEST file: what workloads cost and what value Finance can book. */
  evidence: { title: string; report: VestReport; booked: number; claims: number } | null;
  /** Value claims from the Investment Case (Tokenomics Foundation method), full currency units a year. */
  claims: (ClaimsSummary & { currency: string }) | null;
  assumptions: AssumptionRow[];
  answer: string;
}

const num = (x: number, d = 0) => x.toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d });
const cur = (x: number, c: string, d?: number) => `${c} ${num(x, d ?? (Math.abs(x) < 10 ? 2 : 0))}`;
const pc = (x: number) => `${Math.round(x * 100)}%`;
const mo = (m: number | null) => (m === null ? 'never' : m < 1 ? 'under 1 month' : m <= 1 ? '1 month' : `${Math.ceil(m)} months`);

export function buildPack(all: LoadedScenario[], policy: BoardPolicy): BoardPack {
  const ucFile = latest(all, 'ai-use-case-check');
  const invFile = latest(all, 'investment-case');

  let useCase: BoardPack['useCase'] = null;
  if (ucFile) {
    const { screen: _s, ...inputs } = ucFile.envelope.inputs as unknown as UseCaseInputs & { screen: string };
    const result = evaluateUseCase(inputs);
    const carbon = inputs.carbon ? evaluateCarbon(inputs.carbon, inputs.tasksPerMonth, inputs.successRate) : null;
    useCase = { inputs, result, carbon, title: ucFile.envelope.title };
  }

  let investment: BoardPack['investment'] = null;
  if (invFile) {
    const { screen: _s, realisation, ...inputs } = invFile.envelope.inputs as unknown as InvestmentInputs & { screen: string; realisation?: number };
    const result = evaluateInvestment(inputs, typeof realisation === 'number' ? realisation : 1);
    investment = { inputs, result, chosen: result[policy.option], title: invFile.envelope.title };
  }

  const evFile = latest(all, 'vest-evidence');
  let evidence: BoardPack['evidence'] = null;
  if (evFile) {
    try {
      const report = analyseVest((evFile.envelope.inputs as unknown as { tables: VestTables }).tables);
      evidence = {
        title: evFile.envelope.title, report,
        booked: report.claims.filter((c) => c.status === 'Booked').length,
        claims: report.claims.length,
      };
    } catch {
      evidence = null; // a damaged evidence file never blocks the rest of the pack
    }
  }

  const layers = layerStatuses(useCase, investment, policy, evidence);
  const value = investment
    ? {
        reported: investment.result.naive.at.netValue,
        booked: investment.chosen.at.netValue,
        currency: investment.inputs.currency,
        unit: investment.inputs.unitLabel,
        realisation: investment.result.realisation,
        years: investment.inputs.years,
      }
    : null;
  let claims: BoardPack['claims'] = null;
  if (investment?.inputs.valueClaims?.length) {
    try {
      claims = { ...summariseClaims(investment.inputs.valueClaims), currency: investment.inputs.currency };
    } catch {
      claims = null; // a damaged claim never blocks the rest of the pack
    }
  }
  return { useCase, investment, layers, value, claims, evidence, assumptions: assumptions(useCase, investment, policy), answer: answer(layers, value, investment) };
}

function layerStatuses(uc: BoardPack['useCase'], inv: BoardPack['investment'], p: BoardPolicy, ev: BoardPack['evidence']): LayerStatus[] {
  const ws = ev?.report.workloads ?? [];
  const measured = ws.length
    ? ` Measured (VEST): ${ws.map((w) => `${w.workloadId} ${w.cpqo === null ? 'no qualified outcomes' : `${cur(w.cpqo, ev!.report.currency)} per qualified outcome`}, scrap ${w.scrapRate === null ? 'n/a' : pc(w.scrapRate)}`).join('; ')}.`
    : '';
  const out: LayerStatus[] = [];

  // L1: attested controls, with the success-rate headroom as context.
  const ticked = CONTROLS.filter((c) => p.controls[c.id]).length;
  let headroom = '';
  if (uc) {
    // AI + human redo on failures = human cost  ⇔  success rate = AI cost per task / human cost per task.
    const be = uc.result.humanCostPerTask > 0 ? uc.result.tcaPerTask.high / uc.result.humanCostPerTask : null;
    headroom = be === null ? '' : be >= 1 ? ' AI never beats the human cost at any success rate.' : ` Success rate ${pc(uc.inputs.successRate)}; AI stops paying below ${pc(be)} (high-cost case).`;
  }
  out.push({
    id: 'L1', name: 'Agentic AI governance', question: 'Are humans in control of what the AI does?',
    kpi: `${ticked} of ${CONTROLS.length} controls attested.${headroom}`,
    status: ticked === CONTROLS.length ? 'holds' : ticked > 0 ? 'depends' : 'fails',
    rule: 'Sponsor attestation: all controls in place = holds, some = depends, none = does not hold.',
  });

  // L2: payback against the board's horizon, over the cost range.
  if (uc) {
    const pb = uc.result.paybackMonths;
    const within = (m: number | null) => m !== null && m <= p.paybackMonths;
    out.push({
      id: 'L2', name: 'Cloud-enabled delivery', question: 'Does the build pay back in time?',
      kpi: `Payback ${mo(pb.value)}${mo(pb.low) === mo(pb.high) ? '' : ` (range ${mo(pb.low)} to ${mo(pb.high)})`}; board limit ${p.paybackMonths} months.`,
      status: within(pb.high) ? 'holds' : within(pb.low) ? 'depends' : 'fails',
      rule: 'Whole payback range within the board limit = holds; only the low end = depends.',
    });
  } else out.push(notMeasured('L2', 'Cloud-enabled delivery', 'Does the build pay back in time?', 'Load an AI Use-Case Check scenario.'));

  // L3: unit economics vs the human baseline (the Use-Case Check verdict).
  if (uc) {
    const c = uc.inputs.currency;
    const o = uc.result.costPerOutcome;
    out.push({
      id: 'L3', name: 'AI-enhanced FinOps loop', question: 'Is each AI outcome cheaper than a person doing it?',
      kpi: `Cost per successful outcome ${cur(o.value, c)} (${cur(o.low, c)} to ${cur(o.high, c)}) vs ${cur(uc.result.humanCostPerTask, c)} by a person.${measured}`,
      status: uc.result.verdict === 'saves' ? 'holds' : uc.result.verdict === 'marginal' ? 'depends' : 'fails',
      rule: 'Monthly saving above 0 across the cost range = holds; for part of it = depends.',
    });
  } else if (measured) {
    out.push({
      id: 'L3', name: 'AI-enhanced FinOps loop', question: 'Is each AI outcome cheaper than a person doing it?',
      kpi: measured.trim(),
      status: 'no-target',
      rule: 'Measured from VEST evidence, but no human cost to compare it with: load an AI Use-Case Check scenario.',
    });
  } else out.push(notMeasured('L3', 'AI-enhanced FinOps loop', 'Is each AI outcome cheaper than a person doing it?', 'Load an AI Use-Case Check scenario.'));

  // L4: carbon, against an optional budget.
  if (uc?.carbon) {
    const kg = uc.carbon.kgPerMonth;
    const region = findRegion(uc.inputs.carbon!.region);
    out.push({
      id: 'L4', name: 'Sustainability and compliance', question: 'Do we know, and control, its carbon?',
      kpi: `${num(kg, kg < 10 ? 2 : 0)} kg CO₂e a month in ${region.location}${p.carbonKgPerMonth !== null ? `; budget ${num(p.carbonKgPerMonth)} kg` : ''}.`,
      status: p.carbonKgPerMonth === null ? 'no-target' : kg <= p.carbonKgPerMonth ? 'holds' : 'fails',
      rule: 'Within the carbon budget = holds. No budget set = measured, no target.',
    });
  } else out.push(notMeasured('L4', 'Sustainability and compliance', 'Do we know, and control, its carbon?', uc ? 'No energy figure in the use-case scenario.' : 'Load an AI Use-Case Check scenario with carbon.'));

  // L5: value the board can book, stress-tested at half the planned benefit.
  if (inv) {
    const c = inv.chosen;
    out.push({
      id: 'L5', name: 'Executive accountability', question: 'Is the return one the board can defend?',
      kpi: `${c.name}: WA-ROI ${pc(c.at.roi)} at ${pc(inv.result.realisation)} realisation, ${pc(c.atHalf.roi)} at 50%.${ev ? ` Measured: ${ev.booked} of ${ev.claims} value claims hold as Booked.` : ''}`,
      status: c.atHalf.roi > 0 ? 'holds' : c.at.roi > 0 ? 'depends' : 'fails',
      rule: 'Positive even at 50% benefit realisation = holds; only at the planned level = depends.',
    });
  } else out.push(notMeasured('L5', 'Executive accountability', 'Is the return one the board can defend?', 'Load an Investment Case scenario.'));

  return out;
}

const notMeasured = (id: LayerStatus['id'], name: string, question: string, kpi: string): LayerStatus => ({
  id, name, question, kpi, status: 'not-measured', rule: 'No scenario provides this figure yet.',
});

function assumptions(uc: BoardPack['useCase'], inv: BoardPack['investment'], p: BoardPolicy): AssumptionRow[] {
  const rows: AssumptionRow[] = [];
  if (uc) {
    const i = uc.inputs;
    rows.push(
      { label: 'Tasks per month', value: num(i.tasksPerMonth), evidence: 'user' },
      { label: 'Human cost per task', value: cur(i.humanCostPerTask, i.currency), evidence: 'user' },
      { label: 'AI success rate', value: pc(i.successRate), evidence: 'assumed' },
      { label: 'Token prices', value: i.priceModel ? i.priceModel.split('|').join(' ') : `USD ${i.pricesUsd.inputPerM} in / ${i.pricesUsd.outputPerM} out per 1M`, evidence: i.priceModel ? 'practitioner' : 'assumed' },
      { label: 'Tokens as share of total AI cost', value: `${pc(i.tokenShareOfTCA.value)} (${pc(i.tokenShareOfTCA.low)} to ${pc(i.tokenShareOfTCA.high)})`, evidence: 'practitioner' },
      { label: `Exchange rate, ${i.currency} per USD`, value: num(i.fxRate, 2), evidence: 'assumed' },
    );
    if (i.carbon?.energyWhPerTask != null)
      rows.push(
        { label: 'Energy per task', value: `${num(i.carbon.energyWhPerTask, 2)} Wh`, evidence: i.carbon.energySource ? 'practitioner' : 'user', source: i.carbon.energySource || undefined },
        { label: 'Grid carbon intensity', value: `${i.carbon.region}, ${REGION_DATA.year}`, evidence: 'practitioner', source: REGION_DATA.source },
      );
  }
  if (inv) {
    const o = inv.inputs[p.option];
    const u = `${inv.inputs.currency} ${inv.inputs.unitLabel}`;
    rows.push(
      { label: 'Benefit realisation', value: pc(inv.result.realisation), evidence: 'user' },
      { label: 'Platform build and running cost', value: `${num(inv.inputs.platformBuild, 1)} + ${num(inv.inputs.platformRunPerYear, 1)}/year ${u}`, evidence: 'user' },
      { label: `Rework and AI error cost (${o.name.split(':')[0]})`, value: `${num(o.rework, 1)} ${u}`, evidence: 'assumed' },
      { label: `Value of people working with AI (${o.name.split(':')[0]})`, value: `${num(o.augmentationUplift, 1)} ${u}`, evidence: 'assumed' },
    );
  }
  rows.push({ label: 'Board payback limit', value: `${p.paybackMonths} months`, evidence: 'user' });
  return rows;
}

function answer(layers: LayerStatus[], value: BoardPack['value'], inv: BoardPack['investment']): string {
  const n = (s: Status) => layers.filter((l) => l.status === s).length;
  const v = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const risk = `Risks: ${n('holds')} of 5 layers hold, ${v(n('depends'), 'depends', 'depend')} on assumptions, ${v(n('fails'), 'does', 'do')} not hold, ${v(n('not-measured') + n('no-target'), 'lacks', 'lack')} a measure or target.`;
  if (!value || !inv) return `No investment case loaded, so there is no bookable value to report. ${risk}`;
  const u = `${value.currency} ${num(value.booked, 1)} ${value.unit}`;
  const book =
    value.booked > 0
      ? `${n('holds') === 5 ? 'Yes' : 'Yes, with conditions'}: ${inv.chosen.name} books ${u} net over ${value.years} years at ${pc(value.realisation)} benefit realisation`
      : `Not yet: ${inv.chosen.name} loses ${value.currency} ${num(-value.booked, 1)} ${value.unit} over ${value.years} years at ${pc(value.realisation)} benefit realisation`;
  return `${book}, against ${value.currency} ${num(value.reported, 1)} ${value.unit} that a cost-only report would show. ${risk}`;
}
