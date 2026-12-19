import { describe, it, expect } from 'vitest';
import { evaluateClaim, summariseClaims, OUTCOME_CATEGORIES, type ValueClaimInput } from '../src';

/** Tokenomics Foundation RC3 worked example: review 45 → 10 min, +8 min triage, 200 PRs a week. */
const review: ValueClaimInput = {
  name: 'Faster code review', categoryId: 'capacity-gain', unit: 'minutes',
  grossChangePerUnit: 35, volume: 200, provenance: 'measured', qualityFloor: 'PR merged and no rollback for 14 days',
  missedFloor: 0, costCreated: 8 * 200, harmFromMisses: 0,
  conversionRate: 1 / 60, conversionHops: 1, estimatedHops: 0,
  destination: 'none', attestor: '', attestedOn: '',
};

const booked: ValueClaimInput = {
  name: 'Contractor budget cut', categoryId: 'cost-avoidance', unit: 'MUR', grossChangePerUnit: 1, volume: 1_200_000,
  provenance: 'measured', qualityFloor: 'Contract ended', missedFloor: 0, costCreated: 200_000, harmFromMisses: 0,
  conversionRate: 1, conversionHops: 0, estimatedHops: 0, destination: 'spend-removed', attestor: 'Finance controller', attestedOn: '2026-12-01',
};

describe('Value claims (Tokenomics Foundation Value Classification, provisional)', () => {
  it('has ten outcome categories in three groups', () => {
    expect(OUTCOME_CATEGORIES).toHaveLength(10);
    expect(new Set(OUTCOME_CATEGORIES.map((c) => c.group))).toEqual(new Set(['Dollar', 'Labor', 'Intangible']));
  });
  it('worked example: 35×200 − 1,600 = 5,400 net minutes = 90 hours a week, reported only (no ledger line)', () => {
    const r = evaluateClaim(review);
    expect(r.gross).toBe(7000);
    expect(r.net).toBe(5400);
    expect(r.value).toBeCloseTo(90, 10);
    expect(r.status).toBe('Reported');
    expect(r.reasons.join(' ')).toMatch(/No ledger line/);
  });
  it('a measured, attested, destined claim with ≤ 2 estimated hops is Booked', () => {
    const r = evaluateClaim(booked);
    expect(r.value).toBe(1_000_000);
    expect(r.status).toBe('Booked');
    expect(r.reasons).toEqual([]);
  });
  it('3 estimated hops → Reported', () => {
    const r = evaluateClaim({ ...booked, conversionHops: 3, estimatedHops: 3 });
    expect(r.status).toBe('Reported');
  });
  it('missing attestation → Reported (VEST: Booked needs attestor and date)', () => {
    expect(evaluateClaim({ ...booked, attestedOn: '' }).status).toBe('Reported');
  });
  it('rejects estimated hops above conversion hops and unknown categories', () => {
    expect(() => evaluateClaim({ ...booked, conversionHops: 1, estimatedHops: 2 })).toThrow();
    expect(() => evaluateClaim({ ...booked, categoryId: 'magic' })).toThrow();
  });
  it('summary: reported counts both, booked only the attested one; realisation = booked ÷ reported', () => {
    const money = { ...review, conversionRate: 500 / 60 }; // MUR 500 an hour → MUR 45,000 a week
    const s = summariseClaims([money, booked]);
    expect(s.reported).toBeCloseTo(45_000 + 1_000_000, 6);
    expect(s.booked).toBe(1_000_000);
    expect(s.realisation).toBeCloseTo(1_000_000 / 1_045_000, 10);
    expect(s.byDestination['spend-removed']).toBe(1_000_000);
  });
});
