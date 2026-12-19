/**
 * Types and summaries for checks against the official FOCUS 1.5 requirements
 * model. This module holds no rule data, so the page can import it without
 * pulling the model into its bundle; the checker itself lives in rules.ts and
 * runs where the file is read (a Web Worker in the app).
 */

export type ModelDatasetId = 'CostAndUsage' | 'ContractCommitment' | 'InvoiceDetail' | 'BillingPeriod';
export type RuleKeyword = 'MUST' | 'MUST NOT' | 'SHOULD' | 'SHOULD NOT' | 'MAY' | 'RECOMMENDED';

/**
 * What happened to one rule (a leaf of the requirements model):
 * - pass / fail: checked on the data.
 * - dynamic: the model marks it as needing human judgement (no machine check).
 * - may: a MAY rule; it permits something, so there is nothing to fail.
 * - missing-column: a column the check reads is not in the file.
 * - not-checked: FiceCal does not run this check function (see `note`).
 */
export type RuleStatus = 'pass' | 'fail' | 'dynamic' | 'may' | 'missing-column' | 'not-checked';

export interface RuleResult {
  id: string;
  /** The rule's own words from the specification (MustSatisfy). */
  text: string;
  keyword: RuleKeyword;
  /** Column, attribute or dataset the rule belongs to. */
  ref: string;
  /** Applicability conditions (from this rule and its parents) that must hold for the rule to apply. */
  gate: string[];
  status: RuleStatus;
  /** Rows (or groups, for distinct-count rules) that broke the rule. */
  violations: number;
  /** Rows the rule applied to (its row condition held). */
  appliedRows: number;
  examples: { row?: number; value: string }[];
  note?: string;
}

export interface ConditionInfo {
  id: string;
  description: string;
  /** Columns in the file that suggest the condition holds (their rules are gated on it). */
  evidence: string[];
  /** The whole dataset is gated on it, so a file of this dataset meets it by definition. */
  implied: boolean;
}

export interface ConformanceReport {
  dataset: ModelDatasetId;
  modelVersion: string;
  source: string;
  license: string;
  rows: number;
  results: RuleResult[];
  conditions: ConditionInfo[];
}

/** How a rule reads once the user has said which applicability conditions hold. */
export type EffectiveStatus = RuleStatus | 'not-applicable';
export type RuleSeverity = 'error' | 'warning';

export const severityOf = (k: RuleKeyword): RuleSeverity | null =>
  k === 'MUST' || k === 'MUST NOT' ? 'error' : k === 'MAY' ? null : 'warning';

export function effectiveStatus(r: RuleResult, declared: ReadonlySet<string>): EffectiveStatus {
  return r.gate.every((g) => declared.has(g)) ? r.status : 'not-applicable';
}

export interface ConformanceSummary {
  total: number;
  checked: number;
  passed: number;
  errors: number;
  warnings: number;
  notApplicable: number;
  dynamic: number;
  may: number;
  missingColumn: number;
  notChecked: number;
  /** Every checked MUST rule held. */
  mustRulesHold: boolean;
}

export function summariseConformance(report: ConformanceReport, declared: ReadonlySet<string>): ConformanceSummary {
  const s: ConformanceSummary = {
    total: report.results.length,
    checked: 0,
    passed: 0,
    errors: 0,
    warnings: 0,
    notApplicable: 0,
    dynamic: 0,
    may: 0,
    missingColumn: 0,
    notChecked: 0,
    mustRulesHold: true,
  };
  for (const r of report.results) {
    const st = effectiveStatus(r, declared);
    if (st === 'pass' || st === 'fail') s.checked++;
    if (st === 'pass') s.passed++;
    else if (st === 'fail') {
      if (severityOf(r.keyword) === 'error') s.errors++;
      else s.warnings++;
    } else if (st === 'not-applicable') s.notApplicable++;
    else if (st === 'dynamic') s.dynamic++;
    else if (st === 'may') s.may++;
    else if (st === 'missing-column') s.missingColumn++;
    else s.notChecked++;
  }
  s.mustRulesHold = s.errors === 0;
  return s;
}

/** Conditions the file itself suggests (a gated column is present). */
export const suggestedConditions = (report: ConformanceReport): string[] =>
  report.conditions.filter((c) => c.implied || c.evidence.length > 0).map((c) => c.id);
