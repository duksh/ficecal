/**
 * Value claims: turning an AI result into value Finance can book.
 * Source: Tokenomics Foundation, "Classifying and Measuring Realized Value
 * from AI" (Release Candidate 3, 2026-12-09, provisional), steps
 *   Observe → Net → Convert → Book,
 * and VEST Schema v0.3 (Value.ValueStatus 'Reported' | 'Booked', with an
 * attestor and date required for Booked).
 *
 * The status rule below is FiceCal's reading of those documents; the
 * Foundation sets no fixed threshold ("three estimation hops" is the point it
 * names for reporting rather than booking).
 */

export type ValueGroup = 'Dollar' | 'Labor' | 'Intangible';

export interface OutcomeCategory {
  id: string;
  name: string;
  group: ValueGroup;
  /** How the Foundation suggests measuring it. */
  measure: string;
}

/** The ten outcome categories (Tokenomics Foundation, RC3). */
export const OUTCOME_CATEGORIES: OutcomeCategory[] = [
  { id: 'revenue-enablement', name: 'Revenue enablement', group: 'Dollar', measure: 'Revenue line' },
  { id: 'cost-avoidance', name: 'Cost avoidance', group: 'Dollar', measure: 'Operating-expense line' },
  { id: 'capacity-gain', name: 'Capacity gain', group: 'Labor', measure: 'FTE-equivalents freed or more output' },
  { id: 'labor-augmentation', name: 'Labor augmentation', group: 'Labor', measure: 'Hours per unit of work, then money' },
  { id: 'labor-automation', name: 'Labor automation', group: 'Labor', measure: 'FTE headcount at loaded cost' },
  { id: 'product-quality', name: 'Product quality', group: 'Intangible', measure: 'Rework cost, satisfaction, refunds or churn' },
  { id: 'speed-to-market', name: 'Speed to market', group: 'Intangible', measure: 'Cycle time, then revenue or money' },
  { id: 'risk-reduction', name: 'Risk reduction', group: 'Intangible', measure: 'Incidents per period × cost per incident' },
  { id: 'new-capability', name: 'New capability', group: 'Intangible', measure: 'Viability claim, then revenue' },
  { id: 'employee-engagement', name: 'Employee engagement', group: 'Intangible', measure: 'Retention, survey change, turnover cost' },
];

export type BookDestination = 'new-revenue' | 'revenue-retained' | 'spend-removed' | 'spend-avoided' | 'capital-freed' | 'none';

/** Where booked value lands (Tokenomics Foundation, RC3). 'none' = no ledger line named yet. */
export const BOOK_DESTINATIONS: { id: BookDestination; name: string; ledger: string }[] = [
  { id: 'new-revenue', name: 'New revenue won', ledger: 'P&L revenue' },
  { id: 'revenue-retained', name: 'Revenue retained', ledger: 'P&L revenue' },
  { id: 'spend-removed', name: 'Spend removed', ledger: 'P&L expense: the budget line actually fell' },
  { id: 'spend-avoided', name: 'Spend avoided', ledger: 'Budget variance against plan' },
  { id: 'capital-freed', name: 'Capital freed', ledger: 'Cash flow or balance sheet' },
  { id: 'none', name: 'No ledger line yet', ledger: 'Report only' },
];

export type Provenance = 'measured' | 'sampled' | 'estimated';

export interface ValueClaimInput {
  name: string;
  categoryId: string;
  /** Unit of the observed change, e.g. "minutes", "tickets", "MUR". */
  unit: string;
  /** OBSERVE: change per unit of work (baseline − observed, in the unit above). */
  grossChangePerUnit: number;
  /** OBSERVE: units of work in the period (e.g. PRs per year). */
  volume: number;
  provenance: Provenance;
  /** The Quality Floor: what an output must meet to count (free text). */
  qualityFloor: string;
  /** NET: change lost on outputs that missed the floor (same unit, whole period). */
  missedFloor: number;
  /** NET: extra work the AI created, e.g. triage or checking (same unit, whole period). */
  costCreated: number;
  /** NET: harm caused by misses (same unit, whole period). */
  harmFromMisses: number;
  /** CONVERT: money per unit (1 if the unit is already money). */
  conversionRate: number;
  /** CONVERT: conversion steps from the observed unit to money. */
  conversionHops: number;
  /** CONVERT: how many of those steps rest on an estimate. */
  estimatedHops: number;
  /** BOOK: where the money lands. */
  destination: BookDestination;
  /** BOOK: who in Finance attested the claim (VEST AttestorId). */
  attestor: string;
  /** BOOK: attestation date, YYYY-MM-DD (VEST AttestedDateTime). */
  attestedOn: string;
}

export type ClaimStatus = 'Booked' | 'Reported';

export interface ValueClaimResult {
  gross: number;
  net: number;
  /** Net × conversion rate (money). */
  value: number;
  status: ClaimStatus;
  /** Why the claim is only Reported; empty when Booked. */
  reasons: string[];
  category: OutcomeCategory;
}

/** FiceCal's line: at this many estimated hops a claim is reported, not booked. */
export const MAX_ESTIMATED_HOPS_TO_BOOK = 2;

export function evaluateClaim(c: ValueClaimInput): ValueClaimResult {
  const category = OUTCOME_CATEGORIES.find((x) => x.id === c.categoryId);
  if (!category) throw new RangeError(`unknown outcome category "${c.categoryId}"`);
  for (const [k, v] of [['volume', c.volume], ['missed floor', c.missedFloor], ['cost created', c.costCreated], ['harm', c.harmFromMisses], ['conversion rate', c.conversionRate]] as const)
    if (!(v >= 0)) throw new RangeError(`${k} must be ≥ 0`);
  if (!Number.isInteger(c.conversionHops) || !Number.isInteger(c.estimatedHops) || c.estimatedHops < 0 || c.estimatedHops > c.conversionHops)
    throw new RangeError('hops must be whole numbers, with estimated hops ≤ conversion hops');

  const gross = c.grossChangePerUnit * c.volume;
  const net = gross - c.missedFloor - c.costCreated - c.harmFromMisses;
  const value = net * c.conversionRate;

  const reasons: string[] = [];
  if (c.destination === 'none') reasons.push('No ledger line is named, so nothing can be booked yet.');
  if (c.estimatedHops > MAX_ESTIMATED_HOPS_TO_BOOK)
    reasons.push(`${c.estimatedHops} of the conversion steps are estimates; at 3 or more the claim is reported, not booked.`);
  if (c.provenance === 'estimated') reasons.push('The observed change itself is an estimate; measure or sample it first.');
  if (!c.qualityFloor.trim()) reasons.push('No Quality Floor is stated, so failed outputs may be counted.');
  if (!c.attestor.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(c.attestedOn)) reasons.push('Finance has not attested it (attestor and date are required to book).');
  if (!(value > 0)) reasons.push('The net value is not positive.');

  return { gross, net, value, status: reasons.length === 0 ? 'Booked' : 'Reported', reasons, category };
}

export interface ClaimsSummary {
  reported: number;
  booked: number;
  /** booked ÷ reported (value realization), null when nothing is reported. */
  realisation: number | null;
  byDestination: Record<BookDestination, number>;
  claims: (ValueClaimResult & { name: string; destination: BookDestination })[];
}

/**
 * Totals across claims for DIFFERENT outcomes. Claims are alternative lenses
 * when they describe the same outcome (VEST), so do not list one outcome twice.
 * "Reported" counts every claim with positive value; "booked" only Booked ones.
 */
export function summariseClaims(list: ValueClaimInput[]): ClaimsSummary {
  const byDestination = Object.fromEntries(BOOK_DESTINATIONS.map((d) => [d.id, 0])) as Record<BookDestination, number>;
  let reported = 0;
  let booked = 0;
  const claims = list.map((c) => {
    const r = evaluateClaim(c);
    if (r.value > 0) reported += r.value;
    if (r.status === 'Booked') {
      booked += r.value;
      byDestination[c.destination] += r.value;
    }
    return { ...r, name: c.name, destination: c.destination };
  });
  return { reported, booked, realisation: reported > 0 ? booked / reported : null, byDestination, claims };
}
