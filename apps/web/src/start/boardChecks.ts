/**
 * Board checks for the one-page summary: plain yes / partly / no answers to
 * the questions a board asks, each from a stated rule of thumb. The
 * thresholds are FiceCal's own (labelled Assumed on the page), not a standard.
 */
import type { CloudInputs, CloudResult } from './cloudCheck';
import type { UseCaseResult } from '../lib/useCase';

export type CheckStatus = 'holds' | 'partly' | 'fails' | 'notMeasured' | 'depends';
export type CloudCheckId = 'owners' | 'committed' | 'used' | 'idle' | 'robust';
export type AiCheckId = 'cheaper' | 'payback' | 'robust' | 'quality';

export interface BoardCheck<Id extends string> {
  id: Id;
  status: CheckStatus;
  /** The figure behind the status (share 0..1, or months for payback). */
  value?: number;
}

/** Rules of thumb, shown on the page. */
export const RULES = {
  ownersHolds: 0.9,
  ownersPartly: 0.5,
  coverHolds: 0.8,
  coverPartly: 0.4,
  usedHolds: 0.95,
  usedPartly: 0.8,
  paybackHolds: 12,
  paybackPartly: 24,
};

const band = (x: number, holds: number, partly: number): CheckStatus => (x >= holds ? 'holds' : x >= partly ? 'partly' : 'fails');

export function cloudBoardChecks(i: CloudInputs, r: CloudResult): BoardCheck<CloudCheckId>[] {
  const util = i.measured?.utilisation ?? null;
  return [
    { id: 'owners', status: band(i.traced, RULES.ownersHolds, RULES.ownersPartly), value: i.traced },
    { id: 'committed', status: band(i.cover, RULES.coverHolds, RULES.coverPartly), value: i.cover },
    util === null ? { id: 'used', status: 'notMeasured' } : { id: 'used', status: band(util, RULES.usedHolds, RULES.usedPartly), value: util },
    { id: 'idle', status: 'notMeasured' },
    { id: 'robust', status: i.measured?.coverMeasured ? 'partly' : 'depends' },
  ];
}

export function aiBoardChecks(r: UseCaseResult): BoardCheck<AiCheckId>[] {
  const pay = r.paybackMonths.value;
  return [
    { id: 'cheaper', status: r.verdict === 'saves' ? 'holds' : r.verdict === 'marginal' ? 'partly' : 'fails' },
    pay === null
      ? { id: 'payback', status: 'fails' }
      : { id: 'payback', status: pay <= RULES.paybackHolds ? 'holds' : pay <= RULES.paybackPartly ? 'partly' : 'fails', value: pay },
    // "saves" and "costs more" both hold across the whole token-share range; "marginal" flips inside it.
    { id: 'robust', status: r.verdict === 'marginal' ? 'depends' : 'holds' },
    { id: 'quality', status: 'notMeasured' },
  ];
}
