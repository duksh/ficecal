/**
 * Reads VEST v0.3 CSV files (Tokenomics Foundation, early draft) into the
 * engine's tables. The table is told apart by its columns, so files can be
 * dropped in any order. A FOCUS 1.5 Cost and Usage export works as the
 * CostAndUsage table: the model is read from SkuPriceDetails.ModelId.
 */
import { parseCsv } from '@ficecal/focus';
import type {
  OutcomeStatus, ValueStatus, VestCostRow, VestOutcomeRow, VestTables, VestTaskRow, VestTelemetryRow, VestValueRow,
} from '@ficecal/engine';

export type VestTableId = keyof VestTables;

export const TABLE_NAMES: Record<VestTableId, string> = {
  cost: 'CostAndUsage',
  telemetry: 'Telemetry',
  tasks: 'Task',
  outcomes: 'Outcome',
  values: 'Value',
};

/** The columns FiceCal needs from each table (the schema has more; they are read when present and otherwise ignored). */
const REQUIRED: Record<VestTableId, string[]> = {
  cost: ['ServiceProviderName', 'BillingAccountId', 'ServiceName', 'ChargePeriodStart', 'ChargePeriodEnd', 'ChargeCategory', 'BillingCurrency', 'EffectiveCost'],
  telemetry: ['TaskId', 'OutcomeId', 'WorkloadId', 'ServiceProviderName', 'BillingAccountId', 'TelemetryPeriodStart', 'TelemetryPeriodEnd', 'ActivityWeight'],
  tasks: ['TaskId', 'OutcomeId', 'WorkloadId', 'TaskType', 'TaskQualityBarMet', 'AttemptedTaskCount', 'QualifiedTaskCount'],
  outcomes: ['OutcomeId', 'WorkloadId', 'OutcomeEntryNumber', 'OutcomeRecordedDateTime', 'OutcomeStatus', 'OutcomeType', 'OutcomeQualityBarMet',
    'AttemptedOutcomeCount', 'QualifiedOutcomeCount', 'OutcomeUnit', 'NetOutcomeQuantity'],
  values: ['WorkloadId', 'OutcomeId', 'ValueClaimId', 'StakeholderRoleName', 'ValueCategoryName', 'ConversionMultiplier', 'ValueUnit', 'ValueStatus'],
};

/** Which VEST table a header row belongs to; null when it is none of them. */
export function detectVestTable(header: string[]): VestTableId | null {
  const h = new Set(header.map((c) => c.trim()));
  if (h.has('ValueClaimId')) return 'values';
  if (h.has('OutcomeEntryNumber')) return 'outcomes';
  if (h.has('QualifiedTaskCount')) return 'tasks';
  if (h.has('ActivityWeight')) return 'telemetry';
  if (h.has('EffectiveCost') && h.has('ChargePeriodStart')) return 'cost';
  return null;
}

export interface ReadTable<T extends VestTableId = VestTableId> {
  table: T;
  rows: VestTables[T];
}

/** Parses one CSV file into a VEST table, or throws with the line and column that are wrong. */
export function readVestCsv(text: string): ReadTable {
  const records = parseCsv(text);
  const header = (records[0] ?? []).map((c) => c.trim());
  const table = detectVestTable(header);
  if (!table) throw new Error('This is not a VEST table: no ValueClaimId, OutcomeEntryNumber, QualifiedTaskCount, ActivityWeight or EffectiveCost column.');
  const missing = REQUIRED[table].filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`${TABLE_NAMES[table]} is missing ${missing.join(', ')}.`);
  const col = new Map(header.map((c, i) => [c, i]));

  const rows = records.slice(1).map((r, n) => {
    const line = n + 2;
    const raw = (c: string) => {
      const i = col.get(c);
      const v = i === undefined ? '' : (r[i] ?? '').trim();
      return v;
    };
    const opt = (c: string) => raw(c) || null;
    const str = (c: string) => {
      const v = raw(c);
      if (!v) throw new Error(`Line ${line}: ${c} is empty.`);
      return v;
    };
    const num = (c: string) => {
      const v = Number(str(c));
      if (!Number.isFinite(v)) throw new Error(`Line ${line}: ${c} is not a number.`);
      return v;
    };
    const optNum = (c: string) => (raw(c) ? num(c) : null);
    const bool = (c: string) => {
      const v = str(c).toLowerCase();
      if (v !== 'true' && v !== 'false') throw new Error(`Line ${line}: ${c} must be true or false.`);
      return v === 'true';
    };
    const oneOf = <V extends string>(c: string, allowed: V[]): V => {
      const v = str(c) as V;
      if (!allowed.includes(v)) throw new Error(`Line ${line}: ${c} must be ${allowed.join(' or ')}.`);
      return v;
    };

    switch (table) {
      case 'cost': {
        let model = opt('ModelId') ?? opt('SkuPriceDetails.ModelId');
        const details = opt('SkuPriceDetails');
        if (!model && details) {
          try {
            const id = (JSON.parse(details) as { ModelId?: unknown }).ModelId;
            if (typeof id === 'string') model = id;
          } catch {
            throw new Error(`Line ${line}: SkuPriceDetails is not valid JSON.`);
          }
        }
        return {
          ServiceProviderName: str('ServiceProviderName'), BillingAccountId: str('BillingAccountId'), SubAccountId: opt('SubAccountId'),
          ServiceName: str('ServiceName'), ResourceId: opt('ResourceId'), ModelId: model,
          ChargePeriodStart: str('ChargePeriodStart'), ChargePeriodEnd: str('ChargePeriodEnd'), ChargeCategory: str('ChargeCategory'),
          BillingCurrency: str('BillingCurrency'), EffectiveCost: num('EffectiveCost'),
        } satisfies VestCostRow;
      }
      case 'telemetry':
        return {
          TaskId: str('TaskId'), OutcomeId: str('OutcomeId'), WorkloadId: str('WorkloadId'),
          ServiceProviderName: str('ServiceProviderName'), BillingAccountId: str('BillingAccountId'),
          ResourceId: opt('ResourceId'), ServiceName: opt('ServiceName'), SubAccountId: opt('SubAccountId'), ModelId: opt('ModelId'),
          TelemetryPeriodStart: str('TelemetryPeriodStart'), TelemetryPeriodEnd: str('TelemetryPeriodEnd'), ActivityWeight: num('ActivityWeight'),
        } satisfies VestTelemetryRow;
      case 'tasks':
        return {
          TaskId: str('TaskId'), OutcomeId: str('OutcomeId'), WorkloadId: str('WorkloadId'), TaskType: str('TaskType'),
          TaskQualityBarMet: bool('TaskQualityBarMet'), AttemptedTaskCount: num('AttemptedTaskCount'), QualifiedTaskCount: num('QualifiedTaskCount'),
        } satisfies VestTaskRow;
      case 'outcomes':
        return {
          OutcomeId: str('OutcomeId'), WorkloadId: str('WorkloadId'), OutcomeEntryNumber: num('OutcomeEntryNumber'),
          OutcomeRecordedDateTime: str('OutcomeRecordedDateTime'), OutcomeStatus: oneOf<OutcomeStatus>('OutcomeStatus', ['Pending', 'Settled']),
          OutcomeType: str('OutcomeType'), OutcomeQualityBarMet: bool('OutcomeQualityBarMet'),
          AttemptedOutcomeCount: num('AttemptedOutcomeCount'), QualifiedOutcomeCount: num('QualifiedOutcomeCount'),
          OutcomeUnit: str('OutcomeUnit'), NetOutcomeQuantity: num('NetOutcomeQuantity'),
        } satisfies VestOutcomeRow;
      case 'values':
        return {
          WorkloadId: str('WorkloadId'), OutcomeId: str('OutcomeId'), ValueClaimId: str('ValueClaimId'),
          StakeholderRoleName: str('StakeholderRoleName'), ValueCategoryName: str('ValueCategoryName'),
          ConversionMultiplier: num('ConversionMultiplier'), ValueUnit: str('ValueUnit'),
          ValueStatus: oneOf<ValueStatus>('ValueStatus', ['Reported', 'Booked']), ValueDestination: opt('ValueDestination'),
          AttestorId: opt('AttestorId'), AttestorRoleName: opt('AttestorRoleName'), AttestedDateTime: opt('AttestedDateTime'),
          EvidenceSystemName: opt('EvidenceSystemName'), EvidenceId: opt('EvidenceId'), OutcomeCutoffDateTime: opt('OutcomeCutoffDateTime'),
          RealizedValue: optNum('RealizedValue'), PlannedValue: optNum('PlannedValue'),
        } satisfies VestValueRow;
    }
  });
  return { table, rows } as ReadTable;
}

export const emptyTables = (): VestTables => ({ cost: [], telemetry: [], tasks: [], outcomes: [], values: [] });

/**
 * A made-up support-assistant workload for January 2026, in USD. Every name is
 * fictional. It shows the cases the checks look for: cost with no telemetry,
 * UNLINKED work, a task cohort that fails its quality bar, an outcome amended
 * by a recall, and a Booked claim with no attestor.
 */
export const SAMPLE_FILES: { name: string; text: string }[] = [
  {
    name: 'vest-costandusage.csv',
    text: `ServiceProviderName,BillingAccountId,SubAccountId,ServiceName,ResourceId,ModelId,ChargePeriodStart,ChargePeriodEnd,ChargeCategory,BillingCurrency,EffectiveCost
Example AI Provider,acct-100,,Example Model API,,model-large,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,Usage,USD,1000
Example AI Provider,acct-100,,Example Model API,,model-small,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,Usage,USD,200
Example AI Provider,acct-100,,Example GPU Pool,gpu-pool-1,,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,Usage,USD,300
`,
  },
  {
    name: 'vest-telemetry.csv',
    text: `TaskId,OutcomeId,WorkloadId,ServiceProviderName,BillingAccountId,ResourceId,ServiceName,SubAccountId,ModelId,TelemetryPeriodStart,TelemetryPeriodEnd,ActivityWeight
task_draft_replies,oc_jan_deflections,support-assistant,Example AI Provider,acct-100,,Example Model API,,model-large,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,600
task_triage,oc_jan_deflections,support-assistant,Example AI Provider,acct-100,,Example Model API,,model-large,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,300
UNLINKED,UNLINKED,support-assistant,Example AI Provider,acct-100,,Example Model API,,model-large,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,100
task_summaries,oc_jan_deflections,support-assistant,Example AI Provider,acct-100,,Example Model API,,model-small,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,50
task_refund_calc,oc_jan_deflections,support-assistant,Example AI Provider,acct-100,,Example Model API,,model-small,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,50
`,
  },
  {
    name: 'vest-task.csv',
    text: `TaskId,OutcomeId,WorkloadId,TaskPeriodStart,TaskPeriodEnd,TaskType,TaskQualityBarMet,AttemptedTaskCount,QualifiedTaskCount
task_draft_replies,oc_jan_deflections,support-assistant,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,reply_draft,true,400,380
task_triage,oc_jan_deflections,support-assistant,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,ticket_triage,true,200,150
task_summaries,oc_jan_deflections,support-assistant,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,case_summary,true,100,100
task_refund_calc,oc_jan_deflections,support-assistant,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,refund_calc,false,50,0
`,
  },
  {
    name: 'vest-outcome.csv',
    text: `OutcomeId,WorkloadId,OutcomeEntryNumber,OutcomePeriodStart,OutcomePeriodEnd,OutcomeRecordedDateTime,OutcomeStatus,OutcomeType,OutcomeQualityBarMet,AttemptedOutcomeCount,QualifiedOutcomeCount,OutcomeUnit,NetOutcomeQuantity,OutcomeEntryNotes
oc_jan_deflections,support-assistant,1,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,2026-02-03T00:00:00Z,Settled,deflected_ticket,true,600,560,deflected_tickets,560,
oc_jan_deflections,support-assistant,2,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,2026-02-10T00:00:00Z,Settled,deflected_ticket,true,0,-10,deflected_tickets,-10,10 customers came back within 7 days
`,
  },
  {
    name: 'vest-value.csv',
    text: `WorkloadId,OutcomeId,ValueClaimId,ValuePeriodStart,ValuePeriodEnd,StakeholderRoleName,ValueCategoryName,ConversionMultiplier,ValueUnit,ValueStatus,ValueDestination,AttestorId,AttestorRoleName,AttestedDateTime,EvidenceSystemName,EvidenceId,OutcomeCutoffDateTime,RealizedValue,EstimatedValue,PlannedValue
support-assistant,oc_jan_deflections,vc_cfo_opex,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,CFO,Cost Reduction,6,USD,Booked,Support opex cost centre 4410,fpa-01,FP&A,2026-02-20T00:00:00Z,,,2026-02-15T00:00:00Z,3300,,3600
support-assistant,oc_jan_deflections,vc_cto_capacity,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,CTO,Engineering Capacity,0.25,hours,Reported,,,,,,,2026-02-15T00:00:00Z,137.5,,
support-assistant,oc_jan_deflections,vc_cro_upsell,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,CRO,Incremental Revenue,4,USD,Booked,Revenue: support upsell,,,,,,2026-02-15T00:00:00Z,2200,,
`,
  },
];
