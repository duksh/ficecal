/**
 * VEST evidence: from what an AI workload cost to the value Finance can book.
 * Source: Tokenomics Foundation, VEST Schema v0.3 (2026-12-10, early draft,
 * provisional). Five tables, joined as the schema sets out:
 *
 *   CostAndUsage ──(Consumption Scope + time window)── Telemetry
 *   Telemetry ──(WorkloadId + TaskId)── Task ──(WorkloadId + OutcomeId)── Outcome
 *   Outcome ──(WorkloadId + OutcomeId)── Value
 *
 * Cost is shared out by ActivityWeight within each Consumption Scope and
 * charge window (VEST §3). The KPIs follow VEST §4. FiceCal's own choices are
 * marked "FiceCal:" below; the schema leaves them open.
 */

export const VEST_VERSION = '0.3';
/** Reserved TaskId / OutcomeId for work that cannot be tied to a task or outcome. */
export const UNLINKED = 'UNLINKED';

export interface VestCostRow {
  ServiceProviderName: string;
  BillingAccountId: string;
  SubAccountId: string | null;
  ServiceName: string;
  ResourceId: string | null;
  /** SkuPriceDetails.ModelId (FOCUS 1.5), for pay-per-token charges. */
  ModelId: string | null;
  ChargePeriodStart: string;
  ChargePeriodEnd: string;
  ChargeCategory: string;
  BillingCurrency: string;
  EffectiveCost: number;
}

export interface VestTelemetryRow {
  TaskId: string;
  OutcomeId: string;
  WorkloadId: string;
  ServiceProviderName: string;
  BillingAccountId: string;
  ResourceId: string | null;
  ServiceName: string | null;
  SubAccountId: string | null;
  ModelId: string | null;
  TelemetryPeriodStart: string;
  TelemetryPeriodEnd: string;
  ActivityWeight: number;
}

export interface VestTaskRow {
  TaskId: string;
  OutcomeId: string;
  WorkloadId: string;
  TaskType: string;
  TaskQualityBarMet: boolean;
  AttemptedTaskCount: number;
  QualifiedTaskCount: number;
}

export type OutcomeStatus = 'Pending' | 'Settled';

export interface VestOutcomeRow {
  OutcomeId: string;
  WorkloadId: string;
  OutcomeEntryNumber: number;
  OutcomeRecordedDateTime: string;
  OutcomeStatus: OutcomeStatus;
  OutcomeType: string;
  OutcomeQualityBarMet: boolean;
  AttemptedOutcomeCount: number;
  QualifiedOutcomeCount: number;
  OutcomeUnit: string;
  NetOutcomeQuantity: number;
}

export type ValueStatus = 'Reported' | 'Booked';

export interface VestValueRow {
  WorkloadId: string;
  OutcomeId: string;
  ValueClaimId: string;
  StakeholderRoleName: string;
  ValueCategoryName: string;
  ConversionMultiplier: number;
  ValueUnit: string;
  ValueStatus: ValueStatus;
  ValueDestination: string | null;
  AttestorId: string | null;
  AttestorRoleName: string | null;
  AttestedDateTime: string | null;
  EvidenceSystemName: string | null;
  EvidenceId: string | null;
  OutcomeCutoffDateTime: string | null;
  RealizedValue: number | null;
  PlannedValue: number | null;
}

export interface VestTables {
  cost: VestCostRow[];
  telemetry: VestTelemetryRow[];
  tasks: VestTaskRow[];
  outcomes: VestOutcomeRow[];
  values: VestValueRow[];
}

export interface ClaimCheck {
  claim: VestValueRow;
  /** Status after the checks: a Booked claim that fails one falls back to Reported. */
  status: ValueStatus;
  /** Why a claimed Booked status does not hold, or what else is wrong. */
  issues: string[];
  /** Net outcome as of the cut-off × ConversionMultiplier, where it can be worked out. */
  expectedValue: number | null;
}

export interface RoleLens {
  role: string;
  unit: string;
  booked: number;
  reported: number;
  /** (value − workload cost) ÷ workload cost, per status; null unless the value is in the cost currency. */
  roiBooked: number | null;
  roiReported: number | null;
}

export interface WorkloadReport {
  workloadId: string;
  /** EffectiveCost shared to this workload, UNLINKED and failed tasks included (VEST §4). */
  cost: number;
  unlinkedCost: number;
  failedTaskCost: number;
  /** (UNLINKED + failed-task cost) ÷ cost. */
  scrapRate: number | null;
  /** Σ QualifiedTaskCount ÷ Σ AttemptedTaskCount, UNLINKED left out. */
  taskYield: number | null;
  qualifiedOutcomes: number;
  attemptedOutcomes: number;
  netOutcome: number;
  /** One unit when every outcome of the workload uses it; null when they differ. */
  outcomeUnit: string | null;
  /** Cost per qualified outcome = cost ÷ Σ QualifiedOutcomeCount. */
  cpqo: number | null;
  /** Cost ÷ Σ NetOutcomeQuantity; null when net ≤ 0 or units differ. */
  costPerNetOutcome: number | null;
  /** Σ QualifiedOutcomeCount ÷ Σ AttemptedOutcomeCount. */
  outcomeSurvival: number | null;
  pendingOutcomes: number;
  lenses: RoleLens[];
  /** Σ RealizedValue ÷ Σ PlannedValue over claims with both, in the cost currency. */
  valueRealisation: number | null;
}

export interface VestReport {
  currency: string;
  totalCost: number;
  /** Cost with no matching telemetry, or none with weight: VEST asks for this to be shown, not hidden. */
  unallocatedCost: number;
  workloads: WorkloadReport[];
  claims: ClaimCheck[];
  /** Rows that could not be joined, and similar warnings. */
  notes: string[];
}

const ms = (s: string) => {
  const t = Date.parse(s);
  if (Number.isNaN(t)) throw new Error(`"${s}" is not a date and time.`);
  return t;
};

/** A telemetry row belongs to a cost row's Consumption Scope when every scope column the cost row sets matches. */
function inScope(c: VestCostRow, t: VestTelemetryRow): boolean {
  if (c.ServiceProviderName !== t.ServiceProviderName || c.BillingAccountId !== t.BillingAccountId) return false;
  if (c.ResourceId !== null && c.ResourceId !== t.ResourceId) return false;
  if (c.SubAccountId !== null && c.SubAccountId !== t.SubAccountId) return false;
  if (c.ModelId !== null && c.ModelId !== t.ModelId) return false;
  // ServiceName narrows the scope only where no resource is named (VEST §2.1).
  if (c.ResourceId === null && t.ServiceName !== null && c.ServiceName !== t.ServiceName) return false;
  return true;
}

/** FiceCal: telemetry falls in a charge window when its period lies inside [ChargePeriodStart, ChargePeriodEnd). */
const inWindow = (c: VestCostRow, t: VestTelemetryRow) =>
  ms(t.TelemetryPeriodStart) >= ms(c.ChargePeriodStart) && ms(t.TelemetryPeriodEnd) <= ms(c.ChargePeriodEnd);

const key = (...parts: string[]) => parts.join('\u0000');
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const isCurrency = (u: string) => /^[A-Z]{3}$/.test(u);

/** Checks one value claim against VEST §2.5 and returns the status it can hold. */
export function checkClaim(v: VestValueRow, outcomeEntries: VestOutcomeRow[]): ClaimCheck {
  const issues: string[] = [];
  const settled = outcomeEntries.length > 0 && latest(outcomeEntries).OutcomeStatus === 'Settled';

  let expectedValue: number | null = null;
  if (outcomeEntries.length && v.OutcomeCutoffDateTime) {
    const cut = ms(v.OutcomeCutoffDateTime);
    const net = outcomeEntries.filter((o) => ms(o.OutcomeRecordedDateTime) <= cut).reduce((s, o) => s + o.NetOutcomeQuantity, 0);
    expectedValue = net * v.ConversionMultiplier;
  }

  if (!outcomeEntries.length) issues.push(`No outcome ${v.OutcomeId} in workload ${v.WorkloadId}.`);
  if (v.RealizedValue !== null && outcomeEntries.length && !settled)
    issues.push('The outcome is still Pending, so RealizedValue should stay empty until it settles.');
  if (v.EvidenceId && !v.EvidenceSystemName) issues.push('EvidenceId is given without EvidenceSystemName.');
  if (v.RealizedValue !== null && expectedValue !== null && Math.abs(v.RealizedValue - expectedValue) > Math.max(0.005 * Math.abs(expectedValue), 0.01))
    issues.push(`RealizedValue ${v.RealizedValue} differs from net outcome × multiplier at the cut-off (${round(expectedValue)}).`);

  let status: ValueStatus = v.ValueStatus;
  if (v.ValueStatus === 'Booked') {
    const missing: string[] = [];
    if (!v.ValueDestination) missing.push('ValueDestination');
    if (!v.AttestorId) missing.push('AttestorId');
    if (!v.AttestorRoleName) missing.push('AttestorRoleName');
    if (!v.AttestedDateTime) missing.push('AttestedDateTime');
    if (!v.OutcomeCutoffDateTime) missing.push('OutcomeCutoffDateTime');
    const bookIssues: string[] = [];
    if (missing.length) bookIssues.push(`Booked needs ${missing.join(', ')}.`);
    if (v.AttestorRoleName && v.AttestorRoleName === v.StakeholderRoleName)
      bookIssues.push('The attestor holds the same role as the stakeholder claiming the value.');
    if (v.RealizedValue === null) bookIssues.push('Booked needs a RealizedValue.');
    if (!settled) bookIssues.push('Booked needs a Settled outcome.');
    if (bookIssues.length) {
      status = 'Reported';
      issues.unshift(...bookIssues);
    }
  }
  return { claim: v, status, issues, expectedValue };
}

const latest = (entries: VestOutcomeRow[]) => entries.reduce((a, b) => (b.OutcomeEntryNumber > a.OutcomeEntryNumber ? b : a));
const round = (n: number) => Math.round(n * 100) / 100;

/** Joins the five VEST tables and computes the VEST §4 KPIs per workload. */
export function analyseVest(t: VestTables): VestReport {
  const notes: string[] = [];
  const currencies = [...new Set(t.cost.map((c) => c.BillingCurrency))];
  if (currencies.length > 1) throw new Error(`The cost rows use more than one currency (${currencies.join(', ')}). Load one currency at a time.`);
  const currency = currencies[0] ?? '';

  // 1. Share each cost row out by ActivityWeight over the telemetry in its scope and window.
  const taskCost = new Map<string, number>(); // WorkloadId+TaskId → cost
  const usedTelemetry = new Set<VestTelemetryRow>();
  let totalCost = 0;
  let unallocatedCost = 0;
  for (const c of t.cost) {
    totalCost += c.EffectiveCost;
    const matched = t.telemetry.filter((r) => inScope(c, r) && inWindow(c, r));
    const weight = matched.reduce((s, r) => s + Math.max(r.ActivityWeight, 0), 0);
    if (weight <= 0) {
      unallocatedCost += c.EffectiveCost;
      continue;
    }
    for (const r of matched) {
      usedTelemetry.add(r);
      const k = key(r.WorkloadId, r.TaskId);
      taskCost.set(k, (taskCost.get(k) ?? 0) + (c.EffectiveCost * Math.max(r.ActivityWeight, 0)) / weight);
    }
  }
  const orphanTelemetry = t.telemetry.length - usedTelemetry.size;
  if (orphanTelemetry > 0) notes.push(`${orphanTelemetry} telemetry row(s) match no cost row's scope and charge window, so they carry no cost.`);

  // 2. Per-workload views of tasks, outcomes and values.
  const workloads = new Set<string>([
    ...t.telemetry.map((r) => r.WorkloadId),
    ...t.tasks.map((r) => r.WorkloadId),
    ...t.outcomes.map((r) => r.WorkloadId),
    ...t.values.map((r) => r.WorkloadId),
  ]);

  const outcomeEntries = new Map<string, VestOutcomeRow[]>();
  for (const o of t.outcomes) {
    const k = key(o.WorkloadId, o.OutcomeId);
    outcomeEntries.set(k, [...(outcomeEntries.get(k) ?? []), o]);
  }
  const claims = t.values.map((v) => checkClaim(v, outcomeEntries.get(key(v.WorkloadId, v.OutcomeId)) ?? []));

  const knownTasks = new Set(t.tasks.map((r) => key(r.WorkloadId, r.TaskId)));
  for (const k of taskCost.keys()) {
    const [w, task] = k.split('\u0000') as [string, string];
    if (task !== UNLINKED && !knownTasks.has(k)) notes.push(`Telemetry names task ${task} in workload ${w}, but the Task table has no such task.`);
  }

  const reports: WorkloadReport[] = [...workloads].sort().map((w) => {
    let cost = 0;
    let unlinkedCost = 0;
    for (const [k, c] of taskCost) {
      const [kw, task] = k.split('\u0000') as [string, string];
      if (kw !== w) continue;
      cost += c;
      if (task === UNLINKED) unlinkedCost += c;
    }

    // A task (or cohort) fails when, summed over its rows, it met no quality bar.
    const tasks = t.tasks.filter((r) => r.WorkloadId === w && r.TaskId !== UNLINKED);
    const byTask = new Map<string, { attempted: number; qualified: number; met: boolean }>();
    for (const r of tasks) {
      const s = byTask.get(r.TaskId) ?? { attempted: 0, qualified: 0, met: false };
      s.attempted += r.AttemptedTaskCount;
      s.qualified += r.QualifiedTaskCount;
      s.met ||= r.TaskQualityBarMet && r.QualifiedTaskCount > 0;
      byTask.set(r.TaskId, s);
    }
    let failedTaskCost = 0;
    let attemptedTasks = 0;
    let qualifiedTasks = 0;
    for (const [id, s] of byTask) {
      attemptedTasks += s.attempted;
      qualifiedTasks += s.qualified;
      if (!s.met) failedTaskCost += taskCost.get(key(w, id)) ?? 0;
    }

    const outs = t.outcomes.filter((o) => o.WorkloadId === w && o.OutcomeId !== UNLINKED);
    const attemptedOutcomes = outs.reduce((s, o) => s + o.AttemptedOutcomeCount, 0);
    const qualifiedOutcomes = outs.reduce((s, o) => s + o.QualifiedOutcomeCount, 0);
    const netOutcome = outs.reduce((s, o) => s + o.NetOutcomeQuantity, 0);
    const units = [...new Set(outs.map((o) => o.OutcomeUnit))];
    const outcomeUnit = units.length === 1 ? units[0]! : null;
    const ids = new Set(outs.map((o) => o.OutcomeId));
    const pendingOutcomes = [...ids].filter((id) => latest(outcomeEntries.get(key(w, id))!).OutcomeStatus === 'Pending').length;

    // Claims for one outcome are alternative lenses: total them per stakeholder role, never across roles.
    const lensMap = new Map<string, RoleLens>();
    let realised = 0;
    let planned = 0;
    for (const c of claims.filter((x) => x.claim.WorkloadId === w)) {
      const v = c.claim;
      const k = key(v.StakeholderRoleName, v.ValueUnit);
      const l = lensMap.get(k) ?? { role: v.StakeholderRoleName, unit: v.ValueUnit, booked: 0, reported: 0, roiBooked: null, roiReported: null };
      const amount = v.RealizedValue ?? 0;
      if (c.status === 'Booked') l.booked += amount;
      else l.reported += amount;
      lensMap.set(k, l);
      if (v.ValueUnit === currency && v.RealizedValue !== null && v.PlannedValue !== null) {
        realised += v.RealizedValue;
        planned += v.PlannedValue;
      }
    }
    const lenses = [...lensMap.values()].map((l) => {
      const money = l.unit === currency && isCurrency(l.unit) && cost > 0;
      return {
        ...l,
        roiBooked: money && l.booked ? (l.booked - cost) / cost : null,
        roiReported: money && l.reported ? (l.reported - cost) / cost : null,
      };
    });

    return {
      workloadId: w,
      cost,
      unlinkedCost,
      failedTaskCost,
      scrapRate: ratio(unlinkedCost + failedTaskCost, cost),
      taskYield: ratio(qualifiedTasks, attemptedTasks),
      qualifiedOutcomes,
      attemptedOutcomes,
      netOutcome,
      outcomeUnit,
      cpqo: ratio(cost, qualifiedOutcomes),
      costPerNetOutcome: outcomeUnit !== null ? ratio(cost, netOutcome) : null,
      outcomeSurvival: ratio(qualifiedOutcomes, attemptedOutcomes),
      pendingOutcomes,
      lenses,
      valueRealisation: ratio(realised, planned),
    };
  });

  return { currency, totalCost, unallocatedCost, workloads: reports, claims, notes };
}
