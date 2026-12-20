/**
 * AI use-case check for the executive front door.
 *
 * Three answers (kind of task, tasks a month, cost of one task done by hand)
 * are filled out with a task preset and passed to evaluateUseCase, the same
 * function behind the full AI Use-Case Check. Nothing is re-implemented here.
 *
 * Presets are typical token mixes, labelled "Assumed" on the page; the
 * support preset is the full check's own example.
 */
import { EXAMPLE_INPUTS, evaluateUseCase, type UseCaseInputs, type UseCaseResult } from '../lib/useCase';
import { convert, PER_USD, type Currency } from './money';

export type TaskKind = 'support' | 'documents' | 'drafting';
export const TASKS: TaskKind[] = ['support', 'documents', 'drafting'];

interface Preset {
  callsPerTask: number;
  successRate: number;
  tokensPerCall: UseCaseInputs['tokensPerCall'];
}

export const PRESETS: Record<TaskKind, Preset> = {
  support: { callsPerTask: EXAMPLE_INPUTS.callsPerTask, successRate: EXAMPLE_INPUTS.successRate, tokensPerCall: EXAMPLE_INPUTS.tokensPerCall },
  documents: { callsPerTask: 3, successRate: 0.9, tokensPerCall: { inputUncached: 6000, cacheRead: 2000, output: 600, reasoning: 400 } },
  drafting: { callsPerTask: 4, successRate: 0.8, tokensPerCall: { inputUncached: 1500, cacheRead: 1000, output: 1200, reasoning: 600 } },
};

export interface AiInputs {
  task: TaskKind;
  tasksPerMonth: number;
  /** Cost of one task done by hand, in the chosen currency. */
  humanCostPerTask: number;
  currency: Currency;
}

export interface AiCheck {
  inputs: UseCaseInputs;
  result: UseCaseResult;
}

export function toUseCaseInputs(a: AiInputs): UseCaseInputs {
  const p = PRESETS[a.task];
  return {
    ...EXAMPLE_INPUTS,
    useCaseName: a.task,
    tasksPerMonth: a.tasksPerMonth,
    humanCostPerTask: a.humanCostPerTask,
    callsPerTask: p.callsPerTask,
    successRate: p.successRate,
    tokensPerCall: p.tokensPerCall,
    fxRate: PER_USD[a.currency],
    currency: a.currency,
    setupCost: Math.round(convert(EXAMPLE_INPUTS.setupCost, 'MUR', a.currency)),
  };
}

export function evaluateAi(a: AiInputs): AiCheck {
  const inputs = toUseCaseInputs(a);
  return { inputs, result: evaluateUseCase(inputs) };
}
