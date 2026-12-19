import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DATASETS, detectDataset, analyseFocusAnyCsv, addContractApplied, fulfilment, unmatchedApplied, COST_AND_USAGE_COLUMNS,
  type AppliedTotals, type Commitment, type ContractCommitmentReport, type FocusAnyReport, type FocusReport,
} from '../src';

const FIX = fileURLToPath(new URL('./fixtures/focus-spec-v1.5', import.meta.url));
const SAMPLES = fileURLToPath(new URL('../../../apps/web/public/samples', import.meta.url));

function cc(r: FocusAnyReport): ContractCommitmentReport {
  if (r.dataset !== 'contract-commitment') throw new Error(`expected Contract Commitment, got ${r.dataset}`);
  return r;
}
function cu(r: FocusAnyReport): FocusReport {
  if (r.dataset !== 'cost-and-usage') throw new Error(`expected Cost and Usage, got ${r.dataset}`);
  return r;
}

describe('FOCUS 1.5 dataset catalogues', () => {
  it('Contract Commitment has 30 columns and SKU Price 23, generated from the spec', () => {
    expect(DATASETS['contract-commitment'].columns).toHaveLength(30);
    expect(DATASETS['sku-price'].columns).toHaveLength(23);
    expect(COST_AND_USAGE_COLUMNS).toHaveLength(69);
    expect(DATASETS['contract-commitment'].byId.get('ContractCommitmentLifecycleStatus')!.allowedValues).toEqual(
      ['Proposed', 'Pending', 'Active', 'Exhausted', 'Expired', 'Canceled', 'Superseded']);
  });

  it('detects the dataset from the header', () => {
    expect(detectDataset(['BilledCost', 'EffectiveCost', 'ContractApplied'])).toBe('cost-and-usage');
    expect(detectDataset(['ContractCommitmentId', 'ContractId', 'BillingCurrency'])).toBe('contract-commitment');
    expect(detectDataset(['SkuPriceId', 'UnitPrice', 'PricingUnit'])).toBe('sku-price');
  });
});

describe('Contract Commitment dataset', () => {
  it.each([1, 2, 3])('reads official scenario %i as conforming FOCUS 1.5', (n) => {
    const r = cc(analyseFocusAnyCsv(readFileSync(join(FIX, `contract_commitment_scenario_${n}.csv`), 'utf8')));
    expect(r.rowCount).toBe(3);
    expect(r.conforms).toBe(true);
    expect(r.header.missing.Mandatory).toEqual([]);
    expect(r.commitments).toHaveLength(3);
  });

  it('keeps the values of scenario 1 (Aura Web spend pool)', () => {
    const r = cc(analyseFocusAnyCsv(readFileSync(join(FIX, 'contract_commitment_scenario_1.csv'), 'utf8')));
    const pool = r.commitments.find((c) => c.id === 'CMT-SPEND-001')!;
    expect(pool).toMatchObject({ category: 'Spend', model: 'Discontinuous', billingCurrency: 'EUR', cost: 925000, quantity: 1000000, lifecycleStatus: 'Active' });
    expect(r.costByStatus.EUR).toEqual({ Active: 925000 + 46250, Pending: 111000 });
  });

  it('flags a bad lifecycle status and a missing Mandatory column', () => {
    const text = readFileSync(join(FIX, 'contract_commitment_scenario_1.csv'), 'utf8').replace(',Active,', ',Live,');
    const r = cc(analyseFocusAnyCsv(text));
    expect(r.conforms).toBe(false);
    expect(r.issues.find((i) => i.column === 'ContractCommitmentLifecycleStatus')?.rule).toBe('allowed-values');
    const [head, ...rest] = text.split('\n');
    const noUnit = analyseFocusAnyCsv([head!.replace('ContractCommitmentUnit', 'x_Unit'), ...rest].join('\n'));
    expect(cc(noUnit).header.missing.Mandatory).toEqual(['ContractCommitmentUnit']);
  });
});

describe('fulfilment', () => {
  const base: Commitment = {
    id: 'C1', contractId: 'K', description: '', type: '', category: 'Spend', model: 'Discontinuous', benefitCategory: 'Discount',
    fulfillmentInterval: 'Full Period', lifecycleStatus: 'Active', paymentModel: 'No Upfront', serviceProvider: '', invoiceIssuer: '',
    billingCurrency: 'USD', cost: 1000, quantity: null, unit: '', discountPercentage: null,
    periodStart: '2025-01-01T00:00:00Z', periodEnd: '2026-01-01T00:00:00Z', durationType: '1 Year',
  };

  it('sums ContractApplied cost per commitment and currency, and quantity per unit', () => {
    const t: Record<string, AppliedTotals> = {};
    addContractApplied(t, JSON.stringify({ Elements: [{ ContractId: 'K', ContractCommitmentId: 'C1', ContractCommitmentAppliedCost: 100 }] }), 'USD');
    addContractApplied(t, JSON.stringify({ Elements: [{ ContractId: 'K', ContractCommitmentId: 'C1', ContractCommitmentAppliedCost: 50 },
      { ContractId: 'K', ContractCommitmentId: 'C2', ContractCommitmentAppliedQuantity: 7, ContractCommitmentAppliedUnit: 'Hours' }] }), 'USD');
    addContractApplied(t, 'not json', 'USD');
    addContractApplied(t, '', 'USD');
    expect(t.C1!.costByCurrency).toEqual({ USD: 150 });
    expect(t.C1!.rows).toBe(2);
    expect(t.C2!.quantityByUnit).toEqual({ Hours: 7 });
  });

  it('Spend is measured in cost, Usage in quantity, with pace against elapsed time', () => {
    const applied: Record<string, AppliedTotals> = {
      C1: { contractId: 'K', costByCurrency: { USD: 400 }, quantityByUnit: {}, rows: 1 },
      C2: { contractId: 'K', costByCurrency: {}, quantityByUnit: { Hours: 100, GB: 999 }, rows: 1 },
    };
    const usage: Commitment = { ...base, id: 'C2', category: 'Usage', cost: null, quantity: 1000, unit: 'Hours', model: 'Continuous', fulfillmentInterval: 'Hourly' };
    const mid = '2025-07-02T12:00:00Z'; // half-way through the year
    const [s, u] = fulfilment([base, usage], applied, mid);
    expect(s!.measure).toBe('cost');
    expect(s!.fulfilled).toBeCloseTo(0.4, 9);
    expect(s!.elapsed).toBeCloseTo(0.5, 2);
    expect(s!.projected).toBeCloseTo(800, 0);
    expect(s!.status).toBe('behind');
    expect(u!.measure).toBe('quantity');
    expect(u!.applied).toBe(100);
    expect(u!.status).toBe('behind');
    expect(u!.note).toMatch(/GB are not counted/);
    expect(u!.note).toMatch(/use-it-or-lose-it/);
  });

  it('fulfilled, on track, ended short, not started and no data', () => {
    const ap = (usd: number): Record<string, AppliedTotals> => ({ C1: { contractId: 'K', costByCurrency: { USD: usd }, quantityByUnit: {}, rows: 1 } });
    expect(fulfilment([base], ap(1200), '2025-03-01T00:00:00Z')[0]!.status).toBe('fulfilled');
    expect(fulfilment([base], ap(480), '2025-07-02T12:00:00Z')[0]!.status).toBe('on-track');
    expect(fulfilment([base], ap(900), '2026-02-01T00:00:00Z')[0]!.status).toBe('ended-short');
    expect(fulfilment([base], {}, '2024-12-01T00:00:00Z')[0]!.status).toBe('not-started');
    expect(fulfilment([base], {}, '2025-06-01T00:00:00Z')[0]!.status).toBe('no-data');
  });

  it('the app samples link up: one on track, one behind, one not started, nothing unmatched', () => {
    const usage = cu(analyseFocusAnyCsv(readFileSync(join(SAMPLES, 'focus-1.5-sample.csv'), 'utf8')));
    const contracts = cc(analyseFocusAnyCsv(readFileSync(join(SAMPLES, 'focus-1.5-contract-commitment-sample.csv'), 'utf8')));
    expect(usage.conforms).toBe(true);
    expect(contracts.conforms).toBe(true);
    expect(usage.lastChargePeriodEnd).toBe('2025-12-01T00:00:00Z');
    const f = Object.fromEntries(fulfilment(contracts.commitments, usage.contractApplied, usage.lastChargePeriodEnd).map((x) => [x.commitment.id, x.status]));
    expect(f).toEqual({ 'CMT-SPEND-FY26': 'on-track', 'CMT-TOKENS-Q4': 'behind', 'CMT-SUPPORT-26': 'not-started' });
    expect(unmatchedApplied(contracts.commitments, usage.contractApplied)).toEqual([]);
    expect(unmatchedApplied([], usage.contractApplied)).toEqual(['CMT-SPEND-FY26', 'CMT-TOKENS-Q4']);
  });
});
