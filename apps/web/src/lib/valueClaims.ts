/**
 * Example value claims for the Investment Case (ILLUSTRATIVE numbers, MUR a year).
 * Method: Tokenomics Foundation, "Classifying and Measuring Realized Value from AI" (RC3, provisional).
 */
import type { ValueClaimInput } from '@ficecal/engine';

export const BLANK_CLAIM: ValueClaimInput = {
  name: 'New claim', categoryId: 'capacity-gain', unit: 'hours', grossChangePerUnit: 0, volume: 0, provenance: 'estimated',
  qualityFloor: '', missedFloor: 0, costCreated: 0, harmFromMisses: 0, conversionRate: 0, conversionHops: 1, estimatedHops: 1,
  destination: 'none', attestor: '', attestedOn: '',
};

export const EXAMPLE_CLAIMS: ValueClaimInput[] = [
  {
    // The Foundation's worked example (45 → 10 min review, +8 min triage, 200 PRs a week), over a year.
    name: 'Faster code review', categoryId: 'capacity-gain', unit: 'minutes',
    grossChangePerUnit: 35, volume: 10_400, provenance: 'measured', qualityFloor: 'PR merged and no rollback for 14 days',
    missedFloor: 0, costCreated: 8 * 10_400, harmFromMisses: 0,
    conversionRate: 500 / 60, conversionHops: 2, estimatedHops: 1,
    destination: 'none', attestor: '', attestedOn: '',
  },
  {
    name: 'Support contractor contract reduced', categoryId: 'labor-automation', unit: 'MUR',
    grossChangePerUnit: 1, volume: 3_000_000, provenance: 'measured', qualityFloor: 'Ticket resolved and not reopened within 7 days',
    missedFloor: 0, costCreated: 400_000, harmFromMisses: 0,
    conversionRate: 1, conversionHops: 0, estimatedHops: 0,
    destination: 'spend-removed', attestor: 'Finance controller', attestedOn: '2026-12-01',
  },
  {
    name: 'Fewer security incidents', categoryId: 'risk-reduction', unit: 'incidents',
    grossChangePerUnit: 1, volume: 6, provenance: 'estimated', qualityFloor: 'Incident class tracked in the register',
    missedFloor: 0, costCreated: 0, harmFromMisses: 0,
    conversionRate: 250_000, conversionHops: 3, estimatedHops: 3,
    destination: 'spend-avoided', attestor: '', attestedOn: '',
  },
];
