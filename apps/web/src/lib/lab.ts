/**
 * Model Lab studies: which inputs drive each headline result, and how sure we
 * can be of it. Each uncertain input has a low / base / high value and an
 * evidence label; ranges are the defaults below unless a scenario file is loaded.
 */
import type { EvidenceLevel, UncertainParam } from '@ficecal/engine';
import { EXAMPLE_INPUTS, evaluateUseCase, type UseCaseInputs } from './useCase';
import { TABLE2_INPUTS, evaluateInvestment, type InvestmentInputs, type OptionInputs } from './investment';

export interface LabParam<I> extends UncertainParam<I> {
  unit: string;
  evidence: EvidenceLevel;
  why: string;
}

export interface Study<I> {
  id: 'use-case' | 'investment-a' | 'investment-b';
  title: string;
  metricLabel: string;
  /** How to show a metric value. */
  format: 'money' | 'percent';
  currency: string;
  threshold: number;
  thresholdLabel: string;
  inputs: I;
  params: LabParam<I>[];
  metric: (i: I) => number;
}

/** A combination the model rejects counts as 'no result' rather than crashing the study. */
const safe = (f: () => number) => {
  try {
    return f();
  } catch {
    return NaN;
  }
};

const scale = (base: number, lo: number, hi: number) => ({ low: base * lo, base, high: base * hi });

export function useCaseStudy(inputs: UseCaseInputs = EXAMPLE_INPUTS): Study<UseCaseInputs> {
  const i = inputs;
  const p = (id: string, label: string, unit: string, evidence: EvidenceLevel, why: string, r: { low: number; base: number; high: number }, apply: (x: UseCaseInputs, v: number) => UseCaseInputs): LabParam<UseCaseInputs> =>
    ({ id, label, unit, evidence, why, ...r, apply });
  return {
    id: 'use-case',
    title: `AI Use-Case Check: ${i.useCaseName}`,
    metricLabel: 'Monthly saving',
    format: 'money',
    currency: i.currency,
    threshold: 0,
    thresholdLabel: 'saves money',
    inputs: i,
    metric: (x) => safe(() => evaluateUseCase(x).monthlySaving.value),
    params: [
      p('successRate', 'AI success rate', 'share', 'assumed', 'Measure in a pilot; failures fall back to a person.',
        { low: Math.max(0.01, i.successRate - 0.15), base: i.successRate, high: Math.min(1, i.successRate + 0.1) }, (x, v) => ({ ...x, successRate: v })),
      p('tokenShareOfTCA', 'Tokens as share of total AI cost', 'share', 'practitioner', 'Tokenomics Foundation (2026, provisional): often 10–25%.',
        { low: i.tokenShareOfTCA.low, base: i.tokenShareOfTCA.value, high: i.tokenShareOfTCA.high }, (x, v) => ({ ...x, tokenShareOfTCA: { ...x.tokenShareOfTCA, value: v } })),
      p('callsPerTask', 'Model calls per task', 'calls', 'assumed', 'Agents loop: plan, look up, check, answer.',
        scale(i.callsPerTask, 0.5, 1.75), (x, v) => ({ ...x, callsPerTask: v })),
      p('humanCostPerTask', 'Human cost per task', i.currency, 'user', 'Fully loaded staff cost; ±20% is typical estimate error.',
        scale(i.humanCostPerTask, 0.8, 1.2), (x, v) => ({ ...x, humanCostPerTask: v })),
      p('tasksPerMonth', 'Tasks per month', 'tasks', 'user', 'Demand forecast; ±30%.',
        scale(i.tasksPerMonth, 0.7, 1.3), (x, v) => ({ ...x, tasksPerMonth: v })),
      p('reasoning', 'Reasoning tokens per call', 'tokens', 'assumed', 'Hidden thinking varies a lot by model and prompt.',
        scale(i.tokensPerCall.reasoning, 0.5, 2), (x, v) => ({ ...x, tokensPerCall: { ...x.tokensPerCall, reasoning: v } })),
      p('outputPerM', 'Output price per 1M tokens', 'USD', 'assumed', 'Illustrative price; replace with your provider’s list price.',
        scale(i.pricesUsd.outputPerM, 0.5, 1.5), (x, v) => ({ ...x, pricesUsd: { ...x.pricesUsd, outputPerM: v } })),
      p('fxRate', `${i.currency} per USD`, 'rate', 'assumed', 'Exchange rate moves; ±5%.',
        scale(i.fxRate, 0.95, 1.05), (x, v) => ({ ...x, fxRate: v })),
    ],
  };
}

export interface InvestmentStudyInputs {
  inputs: InvestmentInputs;
  realisation: number;
}

export function investmentStudy(which: 'a' | 'b', base: InvestmentStudyInputs = { inputs: TABLE2_INPUTS, realisation: 1 }): Study<InvestmentStudyInputs> {
  const o = base.inputs[which];
  const opt = (k: keyof OptionInputs) => (x: InvestmentStudyInputs, v: number): InvestmentStudyInputs => ({ ...x, inputs: { ...x.inputs, [which]: { ...x.inputs[which], [k]: v } } });
  const top = (k: 'salaryPerFte' | 'platformBuild' | 'platformRunPerYear') => (x: InvestmentStudyInputs, v: number): InvestmentStudyInputs => ({ ...x, inputs: { ...x.inputs, [k]: v } });
  const unit = `${base.inputs.currency} ${base.inputs.unitLabel}`.trim();
  const params: LabParam<InvestmentStudyInputs>[] = [
    { id: 'realisation', label: 'Share of automation savings that arrive', unit: 'share', evidence: 'assumed', why: 'Benefit Realisation Factor (proposal Table 1). 40% is a cautious floor.',
      low: Math.min(0.4, base.realisation), base: base.realisation, high: Math.max(base.realisation, 1), apply: (x, v) => ({ ...x, realisation: v }) },
    { id: 'rework', label: 'Rework and AI error cost', unit, evidence: 'assumed', why: 'Implied by Table 2, not stated in the proposal. ±50%.',
      ...scale(o.rework, 0.5, 1.5), apply: opt('rework') },
    { id: 'salaryPerFte', label: 'Yearly cost of one employee', unit, evidence: 'user', why: 'Fully loaded; ±10%.',
      ...scale(base.inputs.salaryPerFte, 0.9, 1.1), apply: top('salaryPerFte') },
    { id: 'platformRunPerYear', label: 'Platform running cost per year', unit, evidence: 'user', why: 'Token and cloud costs often overrun; −25% to +50%.',
      ...scale(base.inputs.platformRunPerYear, 0.75, 1.5), apply: top('platformRunPerYear') },
    { id: 'platformBuild', label: 'Platform build cost', unit, evidence: 'user', why: 'Build estimates often overrun; −10% to +50%.',
      ...scale(base.inputs.platformBuild, 0.9, 1.5), apply: top('platformBuild') },
  ];
  if (o.augmentationUplift > 0)
    params.push({ id: 'augmentationUplift', label: 'Value of people working with AI', unit, evidence: 'assumed', why: 'Implied by Table 2. From none to +50%.',
      low: 0, base: o.augmentationUplift, high: o.augmentationUplift * 1.5, apply: opt('augmentationUplift') });
  if (o.reskillFte > 0)
    params.push({ id: 'reskillCostPerHead', label: 'Reskilling cost per person', unit, evidence: 'user', why: '±25%.',
      ...scale(o.reskillCostPerHead, 0.75, 1.25), apply: opt('reskillCostPerHead') });
  if (o.exitFte > 0)
    params.push({ id: 'severanceMultiple', label: 'Severance, in years of salary', unit: 'years', evidence: 'user', why: 'Depends on law and contracts; −25% to +50%.',
      ...scale(o.severanceMultiple, 0.75, 1.5), apply: opt('severanceMultiple') });
  return {
    id: which === 'a' ? 'investment-a' : 'investment-b',
    title: `Investment Case, option ${o.name}`,
    metricLabel: 'Workforce-Adjusted ROI',
    format: 'percent',
    currency: base.inputs.currency,
    threshold: 0,
    thresholdLabel: 'pays back',
    inputs: base,
    params,
    metric: (x) => safe(() => evaluateInvestment(x.inputs, x.realisation)[which].at.roi),
  };
}
