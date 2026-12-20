import { describe, it, expect } from 'vitest';
import { analyseVest, checkClaim, UNLINKED, type VestTables, type VestValueRow, type VestOutcomeRow } from '../src';

const scope = { ServiceProviderName: 'P', BillingAccountId: 'A', SubAccountId: null, ServiceName: 'API', ResourceId: null };
const jan = { ChargePeriodStart: '2026-01-01T00:00:00Z', ChargePeriodEnd: '2026-02-01T00:00:00Z' };
const tJan = { TelemetryPeriodStart: '2026-01-01T00:00:00Z', TelemetryPeriodEnd: '2026-02-01T00:00:00Z' };
const tel = (TaskId: string, ModelId: string, ActivityWeight: number, WorkloadId = 'w1') => ({
  TaskId, OutcomeId: TaskId === UNLINKED ? UNLINKED : 'o1', WorkloadId, ...scope, ResourceId: null, ServiceName: 'API', ModelId, ...tJan, ActivityWeight,
});
const outcome = (n: number, qualified: number, attempted: number, recorded: string, status: 'Pending' | 'Settled' = 'Settled'): VestOutcomeRow => ({
  OutcomeId: 'o1', WorkloadId: 'w1', OutcomeEntryNumber: n, OutcomeRecordedDateTime: recorded, OutcomeStatus: status, OutcomeType: 'ticket',
  OutcomeQualityBarMet: true, AttemptedOutcomeCount: attempted, QualifiedOutcomeCount: qualified, OutcomeUnit: 'tickets', NetOutcomeQuantity: qualified,
});
const claim = (over: Partial<VestValueRow>): VestValueRow => ({
  WorkloadId: 'w1', OutcomeId: 'o1', ValueClaimId: 'v', StakeholderRoleName: 'CFO', ValueCategoryName: 'Cost Reduction',
  ConversionMultiplier: 6, ValueUnit: 'USD', ValueStatus: 'Booked', ValueDestination: 'Opex 4410', AttestorId: 'f1', AttestorRoleName: 'FP&A',
  AttestedDateTime: '2026-02-20T00:00:00Z', EvidenceSystemName: null, EvidenceId: null, OutcomeCutoffDateTime: '2026-02-15T00:00:00Z',
  RealizedValue: 3300, PlannedValue: 3600, ...over,
});

const tables: VestTables = {
  cost: [
    { ...scope, ModelId: 'large', ...jan, ChargeCategory: 'Usage', BillingCurrency: 'USD', EffectiveCost: 1000 },
    { ...scope, ModelId: 'small', ...jan, ChargeCategory: 'Usage', BillingCurrency: 'USD', EffectiveCost: 200 },
    { ...scope, ServiceName: 'GPU', ResourceId: 'gpu-1', ModelId: null, ...jan, ChargeCategory: 'Usage', BillingCurrency: 'USD', EffectiveCost: 300 },
  ],
  telemetry: [tel('t1', 'large', 600), tel('t2', 'large', 300), tel(UNLINKED, 'large', 100), tel('t3', 'small', 50), tel('t4', 'small', 50)],
  tasks: [
    { TaskId: 't1', OutcomeId: 'o1', WorkloadId: 'w1', TaskType: 'x', TaskQualityBarMet: true, AttemptedTaskCount: 400, QualifiedTaskCount: 380 },
    { TaskId: 't2', OutcomeId: 'o1', WorkloadId: 'w1', TaskType: 'x', TaskQualityBarMet: true, AttemptedTaskCount: 200, QualifiedTaskCount: 150 },
    { TaskId: 't3', OutcomeId: 'o1', WorkloadId: 'w1', TaskType: 'x', TaskQualityBarMet: true, AttemptedTaskCount: 100, QualifiedTaskCount: 100 },
    { TaskId: 't4', OutcomeId: 'o1', WorkloadId: 'w1', TaskType: 'x', TaskQualityBarMet: false, AttemptedTaskCount: 50, QualifiedTaskCount: 0 },
  ],
  outcomes: [outcome(1, 560, 600, '2026-02-03T00:00:00Z'), outcome(2, -10, 0, '2026-02-10T00:00:00Z')],
  values: [
    claim({ ValueClaimId: 'cfo' }),
    claim({ ValueClaimId: 'cro', StakeholderRoleName: 'CRO', ValueCategoryName: 'Incremental Revenue', ConversionMultiplier: 4, RealizedValue: 2200,
      AttestorId: null, AttestorRoleName: null, AttestedDateTime: null, PlannedValue: null }),
  ],
};

describe('VEST v0.3 evidence join (Tokenomics Foundation, provisional)', () => {
  const r = analyseVest(tables);
  const w = r.workloads[0]!;

  it('shares cost by ActivityWeight within each scope and window, and keeps cost with no telemetry apart', () => {
    expect(r.totalCost).toBe(1500);
    expect(r.unallocatedCost).toBe(300);
    expect(w.cost).toBeCloseTo(1200);
    expect(w.unlinkedCost).toBeCloseTo(100);
    expect(w.failedTaskCost).toBeCloseTo(100);
    expect(r.notes).toEqual([]);
  });

  it('computes the VEST §4 KPIs', () => {
    expect(w.scrapRate).toBeCloseTo(200 / 1200);
    expect(w.taskYield).toBeCloseTo(630 / 750);
    expect(w.qualifiedOutcomes).toBe(550); // the recall amendment subtracts 10
    expect(w.cpqo).toBeCloseTo(1200 / 550);
    expect(w.costPerNetOutcome).toBeCloseTo(1200 / 550);
    expect(w.outcomeSurvival).toBeCloseTo(550 / 600);
    expect(w.valueRealisation).toBeCloseTo(3300 / 3600);
  });

  it('keeps each stakeholder role as its own lens, with ROI against the whole workload cost', () => {
    const cfo = w.lenses.find((l) => l.role === 'CFO')!;
    const cro = w.lenses.find((l) => l.role === 'CRO')!;
    expect(cfo.booked).toBe(3300);
    expect(cfo.roiBooked).toBeCloseTo((3300 - 1200) / 1200);
    expect(cro.booked).toBe(0);
    expect(cro.reported).toBe(2200);
    expect(cro.roiReported).toBeCloseTo(1000 / 1200);
  });

  it('downgrades a Booked claim with no attestor to Reported and says why', () => {
    const cro = r.claims.find((c) => c.claim.ValueClaimId === 'cro')!;
    expect(cro.status).toBe('Reported');
    expect(cro.issues[0]).toMatch(/Booked needs AttestorId, AttestorRoleName, AttestedDateTime/);
    expect(r.claims.find((c) => c.claim.ValueClaimId === 'cfo')!.status).toBe('Booked');
  });

  it('uses only amendments recorded by the cut-off for the expected value', () => {
    const early = checkClaim(claim({ OutcomeCutoffDateTime: '2026-02-05T00:00:00Z' }), tables.outcomes);
    expect(early.expectedValue).toBe(560 * 6);
    expect(early.issues.some((i) => i.includes('differs from net outcome'))).toBe(true);
  });

  it('refuses Booked when the attestor holds the stakeholder role, or the outcome is still Pending', () => {
    expect(checkClaim(claim({ AttestorRoleName: 'CFO' }), tables.outcomes).status).toBe('Reported');
    const pending = checkClaim(claim({}), [outcome(1, 550, 600, '2026-02-03T00:00:00Z', 'Pending')]);
    expect(pending.status).toBe('Reported');
    expect(pending.issues).toContain('Booked needs a Settled outcome.');
  });

  it('refuses to mix currencies', () => {
    expect(() => analyseVest({ ...tables, cost: [...tables.cost, { ...tables.cost[0]!, BillingCurrency: 'EUR' }] })).toThrow(/more than one currency/);
  });

  it('flags telemetry that matches no cost row, and tasks the Task table lacks', () => {
    const r2 = analyseVest({ ...tables, telemetry: [...tables.telemetry, tel('t9', 'other', 10), tel('t5', 'large', 0)] });
    expect(r2.notes.some((n) => n.includes('1 telemetry row'))).toBe(true);
    expect(r2.notes.some((n) => n.includes('task t5'))).toBe(true);
  });
});
