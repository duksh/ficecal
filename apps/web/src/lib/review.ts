/**
 * Activity 3 expert-evaluation instrument (DBA proposal F15 §6.0, RQ3 and RQ5).
 * Experts assess the AAPGF conceptual framework and its FiceCal instantiation:
 * relevance, rigour, completeness, FAIR alignment and security controls per
 * layer (4-point scales, for the content validity index), the proposal's
 * Table 4 COSO cross-walk (confirm or contest), three scripted tasks, the
 * five-layer structure, and the System Usability Scale.
 * Answers stay in the browser and are exported by the panellist as a file.
 */
import { canonicalJson, itemValidity, proportion, scaleValidityAverage, sha256Hex, summarise, susScore, type ItemValidity, type Summary } from '@ficecal/engine';

export const INSTRUMENT_ID = 'ficecal-expert-review';
export const INSTRUMENT_VERSION = '1.0.0';

export type LayerId = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
export type CriterionId = 'relevance' | 'rigour' | 'completeness' | 'fair' | 'security' | 'operationalised';

export const LAYERS: { id: LayerId; name: string; summary: string; inFiceCal: string; coso: string }[] = [
  { id: 'L1', name: 'Agentic AI Governance', summary: 'Autonomy levels, human oversight, escalation, bias-risk assessment (FAIR: Fairness).',
    inFiceCal: 'Success rate and human fallback in the AI Use-Case Check; automate-or-augment choice in the Investment Case.', coso: 'Operational and compliance risk' },
  { id: 'L2', name: 'Cloud-Enabled Delivery Patterns', summary: 'How AI workloads are delivered: AI APIs, serverless, Kubernetes, multi-cloud, region choice.',
    inFiceCal: 'Model and price catalogue, region choice for carbon, FOCUS service and region breakdowns.', coso: 'Operational and strategic risk' },
  { id: 'L3', name: 'AI-Enhanced FinOps Loop', summary: 'Cost per token, task and outcome; FOCUS data; commitments; unit economics governed through FinOps Scopes.',
    inFiceCal: 'AI Use-Case Check, FOCUS Explorer (Cost and Usage, Contract Commitment, SKU Price), Model Lab.', coso: 'Financial risk' },
  { id: 'L4', name: 'Sustainability and Compliance Overlay', summary: 'Carbon per task, carbon-aware region choice, embodied carbon, regulatory foresight.',
    inFiceCal: 'Carbon per task panel with dated grid intensity and a region comparison.', coso: 'Compliance and reputational risk' },
  { id: 'L5', name: 'Executive Accountability Mechanism', summary: 'Board-level reporting of AI value and risk, reported vs booked value, audit trail.',
    inFiceCal: 'Investment Case (naive vs workforce-adjusted ROI), scenario files with SHA-256 fingerprints.', coso: 'Strategic risk' },
];

export const CRITERIA: { id: CriterionId; label: string; question: string; anchors: [string, string, string, string] }[] = [
  { id: 'relevance', label: 'Relevance', question: 'How relevant is this layer to governing agentic AI investment?', anchors: ['Not relevant', 'Somewhat relevant', 'Quite relevant', 'Highly relevant'] },
  { id: 'rigour', label: 'Rigour', question: 'Is the layer well grounded in theory and practice?', anchors: ['Not at all', 'Partly', 'Mostly', 'Fully'] },
  { id: 'completeness', label: 'Completeness', question: 'Does the layer cover what it needs to, with nothing important missing?', anchors: ['Not at all', 'Partly', 'Mostly', 'Fully'] },
  { id: 'fair', label: 'FAIR alignment', question: 'Does the layer support the Mauritius FAIR Guidelines where they apply?', anchors: ['Not at all', 'Partly', 'Mostly', 'Fully'] },
  { id: 'security', label: 'Security controls', question: 'Are the security controls embedded in this layer adequate?', anchors: ['Not at all', 'Partly', 'Mostly', 'Fully'] },
  { id: 'operationalised', label: 'FiceCal instantiation', question: 'Does FiceCal put this layer into practice clearly and feasibly?', anchors: ['Not at all', 'Partly', 'Mostly', 'Fully'] },
];

export const COSO_CATEGORIES = ['Strategic', 'Operational', 'Financial', 'Compliance', 'Reputational'] as const;

export type CrossCuttingId = 'security' | 'wtcv';
export const CROSS_CUTTING: { id: CrossCuttingId; name: string; summary: string }[] = [
  { id: 'security', name: 'Security', summary: 'Treated as a property of every layer (for example, "do not save money by cutting logging"), not as a sixth layer.' },
  { id: 'wtcv', name: 'Workforce transition cost and value', summary: 'Severance, reskilling, rework and augmentation value inside the ROI (WA-ROI), across Layers 1, 3 and 5, not as a separate layer.' },
];
export type Placement = 'cross-cutting' | 'own-layer' | 'not-needed';

export type TaskId = 't1' | 't2' | 't3';
export const TASKS: { id: TaskId; title: string; route: string; steps: string[]; check: { question: string; options: string[]; correct: number } }[] = [
  {
    id: 't1', title: 'Is an AI support assistant worth it for an SME?', route: '#/use-case',
    steps: [
      'Open the AI Use-Case Check. It starts with an example: a customer-support assistant.',
      'Read the answer: cost per successful task, payback and the verdict.',
      'Open "Expert mode" and look at the token and price assumptions. Change one and watch the result.',
      'Look at the carbon panel and the list of suggested improvements.',
    ],
    check: { question: 'Which improvement does FiceCal rank first for the example?', options: ['Improve the AI success rate', 'Cut hidden reasoning tokens', 'Raise the prompt-cache hit rate', 'Switch to a cheaper model'], correct: 0 },
  },
  {
    id: 't2', title: 'Check a cloud and AI bill in FOCUS format', route: '#/focus',
    steps: [
      'Open the FOCUS Explorer and press "Try the sample files". This loads a synthetic bill, its contracts and its price list.',
      'Find the effective savings rate and the cost per million AI tokens.',
      'Scroll to the contract commitments and see which one is behind pace.',
      'Scroll to the price list and see whether every price was charged correctly.',
    ],
    check: { question: 'Which contract commitment is behind pace?', options: ['1-year spend agreement', 'Prepaid Solora token pack, Q4', 'Business support plan from January', 'None of them'], correct: 1 },
  },
  {
    id: 't3', title: 'Compare two workforce strategies for an AI programme', route: '#/investment',
    steps: [
      'Open the Investment Case. It shows Table 2 of the research proposal.',
      'Compare the naive FinOps ROI with the workforce-adjusted ROI (WA-ROI) of Options A and B.',
      'Move the realisation slider and note where each option breaks even.',
      'Open the Model Lab and look at which assumption moves each option most.',
    ],
    check: { question: 'Which option has the higher workforce-adjusted ROI when benefits are fully realised?', options: ['The naive FinOps view', 'A: Automate and exit', 'B: Augment and redeploy', 'They are equal'], correct: 2 },
  },
];

export const TASK_OUTCOMES = ['completed', 'partly', 'not-completed'] as const;
export type TaskOutcome = (typeof TASK_OUTCOMES)[number];

/** System Usability Scale (Brooke, 1996), with "FiceCal" as the system. */
export const SUS_ITEMS = [
  'I think that I would like to use FiceCal frequently.',
  'I found FiceCal unnecessarily complex.',
  'I thought FiceCal was easy to use.',
  'I think that I would need the support of a technical person to be able to use FiceCal.',
  'I found the various functions in FiceCal were well integrated.',
  'I thought there was too much inconsistency in FiceCal.',
  'I would imagine that most people would learn to use FiceCal very quickly.',
  'I found FiceCal very cumbersome to use.',
  'I felt very confident using FiceCal.',
  'I needed to learn a lot of things before I could get going with FiceCal.',
];

export const DISCIPLINES = ['FinOps', 'IT service management', 'Enterprise architecture', 'Information security', 'Finance or executive', 'Other'] as const;
export const EXPERIENCE = ['Under 3 years', '3 to 5 years', '6 to 10 years', 'Over 10 years'] as const;

export interface LayerAnswers {
  ratings: Record<CriterionId, number | null>;
  /** true = confirm the proposal's COSO category, false = contest it, null = no answer. */
  cosoConfirm: boolean | null;
  cosoAlternative: string[];
  comment: string;
}

export interface ReviewResponse {
  instrument: typeof INSTRUMENT_ID;
  version: string;
  appVersion: string;
  startedAt: string;
  submittedAt?: string;
  consent: boolean;
  participant: { code: string; discipline: string; experience: string; sector: string };
  tasks: Record<TaskId, { outcome: TaskOutcome | null; check: number | null; ease: number | null; comment: string }>;
  layers: Record<LayerId, LayerAnswers>;
  crossCutting: Record<CrossCuttingId, { relevance: number | null; placement: Placement | null; comment: string }>;
  /** RQ5a: "Five layers is the right structure" on 1–5 (strongly disagree … strongly agree). */
  fiveLayers: { agreement: number | null; comment: string };
  sus: (number | null)[];
  open: { missing: string; barriers: string; other: string };
  /** SHA-256 of the canonical JSON of everything else, added on export. */
  hash?: string;
}

export function emptyResponse(now = new Date().toISOString(), appVersion = '0.0.0'): ReviewResponse {
  const ratings = (): Record<CriterionId, number | null> => ({ relevance: null, rigour: null, completeness: null, fair: null, security: null, operationalised: null });
  return {
    instrument: INSTRUMENT_ID, version: INSTRUMENT_VERSION, appVersion, startedAt: now, consent: false,
    participant: { code: '', discipline: '', experience: '', sector: '' },
    tasks: {
      t1: { outcome: null, check: null, ease: null, comment: '' },
      t2: { outcome: null, check: null, ease: null, comment: '' },
      t3: { outcome: null, check: null, ease: null, comment: '' },
    },
    layers: Object.fromEntries(LAYERS.map((l) => [l.id, { ratings: ratings(), cosoConfirm: null, cosoAlternative: [], comment: "" } as LayerAnswers])) as unknown as Record<LayerId, LayerAnswers>,
    crossCutting: { security: { relevance: null, placement: null, comment: '' }, wtcv: { relevance: null, placement: null, comment: '' } },
    fiveLayers: { agreement: null, comment: '' },
    sus: Array(10).fill(null),
    open: { missing: '', barriers: '', other: '' },
  };
}

/** How much of the form is answered: [answered, total] over the scored items. */
export function progress(r: ReviewResponse): [number, number] {
  const items: unknown[] = [
    ...Object.values(r.tasks).flatMap((t) => [t.outcome, t.check, t.ease]),
    ...Object.values(r.layers).flatMap((l) => [...Object.values(l.ratings), l.cosoConfirm]),
    ...Object.values(r.crossCutting).flatMap((c) => [c.relevance, c.placement]),
    r.fiveLayers.agreement,
    ...r.sus,
  ];
  return [items.filter((x) => x !== null).length, items.length];
}

/** A participant code is short and must not be a name or e-mail: letters, digits and dashes only. */
export const validCode = (code: string) => /^[A-Za-z0-9-]{1,12}$/.test(code) && !code.includes('@');

export async function sealResponse(r: ReviewResponse, now = new Date().toISOString()): Promise<ReviewResponse> {
  const { hash: _drop, ...body } = { ...r, submittedAt: now };
  return { ...body, hash: await sha256Hex(canonicalJson(body)) };
}

export async function verifyResponse(r: ReviewResponse): Promise<boolean> {
  if (!r.hash) return false;
  const { hash, ...body } = r;
  return (await sha256Hex(canonicalJson(body))) === hash;
}

/** Parse one exported file; throws a readable error if it is not a response to this instrument. */
export function parseResponse(text: string): ReviewResponse {
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    throw new Error('This file is not JSON.');
  }
  const r = o as Partial<ReviewResponse>;
  if (r?.instrument !== INSTRUMENT_ID) throw new Error('This file is not a FiceCal expert-review response.');
  if (typeof r.version !== 'string' || r.version.split('.')[0] !== INSTRUMENT_VERSION.split('.')[0])
    throw new Error(`This response uses instrument version ${String(r.version)}; this FiceCal reads version ${INSTRUMENT_VERSION.split('.')[0]}.x.`);
  return r as ReviewResponse;
}

/* -------------------------------------------------------------- analysis -- */

export interface PanelAnalysis {
  n: number;
  disciplines: Record<string, number>;
  /** I-CVI and κ* per layer and criterion. */
  validity: Record<LayerId, Record<CriterionId, ItemValidity>>;
  /** S-CVI/Ave per criterion, over the five layers. */
  scale: Record<CriterionId, number | null>;
  coso: Record<LayerId, { confirm: ReturnType<typeof proportion>; alternatives: Record<string, number> }>;
  crossCutting: Record<CrossCuttingId, { relevance: ItemValidity; placement: Record<string, number> }>;
  tasks: Record<TaskId, { completed: ReturnType<typeof proportion>; correct: ReturnType<typeof proportion>; ease: Summary }>;
  fiveLayers: Summary;
  sus: Summary;
}

const count = (xs: (string | null)[]) => xs.reduce<Record<string, number>>((o, x) => (x ? ((o[x] = (o[x] ?? 0) + 1), o) : o), {});

export function analysePanel(rs: ReviewResponse[]): PanelAnalysis {
  const validity = {} as PanelAnalysis['validity'];
  const coso = {} as PanelAnalysis['coso'];
  for (const l of LAYERS) {
    validity[l.id] = Object.fromEntries(CRITERIA.map((c) => [c.id, itemValidity(rs.map((r) => r.layers[l.id]?.ratings[c.id] ?? null))])) as Record<CriterionId, ItemValidity>;
    coso[l.id] = {
      confirm: proportion(rs.map((r) => r.layers[l.id]?.cosoConfirm ?? null)),
      alternatives: count(rs.filter((r) => r.layers[l.id]?.cosoConfirm === false).flatMap((r) => r.layers[l.id]!.cosoAlternative)),
    };
  }
  const scale = Object.fromEntries(CRITERIA.map((c) => [c.id, scaleValidityAverage(LAYERS.map((l) => validity[l.id][c.id]))])) as PanelAnalysis['scale'];
  const crossCutting = Object.fromEntries(CROSS_CUTTING.map((x) => [x.id, {
    relevance: itemValidity(rs.map((r) => r.crossCutting[x.id]?.relevance ?? null)),
    placement: count(rs.map((r) => r.crossCutting[x.id]?.placement ?? null)),
  }])) as PanelAnalysis['crossCutting'];
  const tasks = Object.fromEntries(TASKS.map((t) => [t.id, {
    completed: proportion(rs.map((r) => (r.tasks[t.id]?.outcome ? r.tasks[t.id].outcome === 'completed' : null))),
    correct: proportion(rs.map((r) => (r.tasks[t.id]?.check === null || r.tasks[t.id]?.check === undefined ? null : r.tasks[t.id].check === t.check.correct))),
    ease: summarise(rs.map((r) => r.tasks[t.id]?.ease ?? null)),
  }])) as PanelAnalysis['tasks'];
  return {
    n: rs.length,
    disciplines: count(rs.map((r) => r.participant.discipline || null)),
    validity, scale, coso, crossCutting, tasks,
    fiveLayers: summarise(rs.map((r) => r.fiveLayers.agreement)),
    sus: summarise(rs.map((r) => susScore(r.sus))),
  };
}

const csvCell = (v: unknown) => {
  const raw = v === null || v === undefined ? '' : String(v);
  // Text that a spreadsheet would run as a formula gets a leading apostrophe; numbers are left alone.
  const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Long-format CSV (one row per participant and item) for R, SPSS or Excel. Free text is guarded against spreadsheet formulas. */
export function responsesToCsv(rs: ReviewResponse[]): string {
  const rows: (string | number | null)[][] = [['participant', 'discipline', 'experience', 'section', 'item', 'value']];
  for (const r of rs) {
    const p = r.participant;
    const add = (section: string, item: string, value: unknown) => rows.push([p.code, p.discipline, p.experience, section, item, value === undefined ? null : (value as string | number | null)]);
    for (const t of TASKS) {
      const a = r.tasks[t.id];
      add('task', `${t.id}.outcome`, a.outcome);
      add('task', `${t.id}.check_correct`, a.check === null ? null : a.check === t.check.correct ? 1 : 0);
      add('task', `${t.id}.ease`, a.ease);
      add('task', `${t.id}.comment`, a.comment);
    }
    for (const l of LAYERS) {
      const a = r.layers[l.id];
      for (const c of CRITERIA) add('layer', `${l.id}.${c.id}`, a.ratings[c.id]);
      add('layer', `${l.id}.coso_confirm`, a.cosoConfirm === null ? null : a.cosoConfirm ? 1 : 0);
      add('layer', `${l.id}.coso_alternative`, a.cosoAlternative.join('; '));
      add('layer', `${l.id}.comment`, a.comment);
    }
    for (const x of CROSS_CUTTING) {
      add('cross-cutting', `${x.id}.relevance`, r.crossCutting[x.id].relevance);
      add('cross-cutting', `${x.id}.placement`, r.crossCutting[x.id].placement);
      add('cross-cutting', `${x.id}.comment`, r.crossCutting[x.id].comment);
    }
    add('structure', 'five_layers', r.fiveLayers.agreement);
    add('structure', 'five_layers.comment', r.fiveLayers.comment);
    r.sus.forEach((v, i) => add('sus', `sus${i + 1}`, v));
    add('sus', 'sus_score', susScore(r.sus));
    add('open', 'missing', r.open.missing);
    add('open', 'barriers', r.open.barriers);
    add('open', 'other', r.open.other);
  }
  return rows.map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}
