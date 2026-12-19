/**
 * Evidence labels — every assumption in FiceCal carries one, so a reader
 * (or an examiner) can see how much to trust each number.
 *
 *  cited        peer-reviewed or official specification source
 *  practitioner industry body / vendor documentation (e.g. FinOps Foundation)
 *  assumed      a modelling assumption with no external source yet
 *  user         supplied by the person running the scenario
 */
export type EvidenceLevel = 'cited' | 'practitioner' | 'assumed' | 'user';

export interface Assumption<T = number> {
  /** Stable id, e.g. "ai.tokenShareOfTCA". */
  id: string;
  value: T;
  unit: string;
  evidence: EvidenceLevel;
  /** Citation or URL. Required for 'cited' and 'practitioner'. */
  source?: string;
  /** Plausible range for sensitivity / Monte Carlo, if known. */
  range?: { low: T; high: T };
  note?: string;
}

/** Throws if a cited/practitioner assumption has no source. */
export function assertAssumption<T>(a: Assumption<T>): Assumption<T> {
  if ((a.evidence === 'cited' || a.evidence === 'practitioner') && !a.source) {
    throw new Error(`Assumption "${a.id}" is labelled ${a.evidence} but has no source.`);
  }
  return a;
}
