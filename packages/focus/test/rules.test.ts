import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CsvParser, RuleChecker, REQUIREMENTS_MODEL_RULE_COUNT, analyseFocusAnyCsv, effectiveStatus, isFocusUnit,
  suggestedConditions, summariseConformance, type ConformanceReport, type FocusAnyReport,
} from '../src';

const FIX = fileURLToPath(new URL('./fixtures/focus-spec-v1.5', import.meta.url));
const SAMPLES = fileURLToPath(new URL('../../../apps/web/public/samples', import.meta.url));

function conformance(r: FocusAnyReport): ConformanceReport {
  if (r.dataset === 'sku-price') throw new Error('SKU Price has no rules in the model');
  return r.conformance;
}
const rows = (text: string) => {
  const out: string[][] = [];
  const p = new CsvParser((r) => out.push(r));
  p.feed(text);
  p.end();
  return out;
};
/** Run the checker on a CSV and return the result for one rule with the given conditions declared. */
function check(dataset: 'CostAndUsage' | 'ContractCommitment', text: string) {
  const [header, ...body] = rows(text);
  const c = new RuleChecker(dataset, header!);
  body.forEach((r, i) => c.check(r, i + 1));
  return c.finish();
}
const rule = (rep: ConformanceReport, id: string) => {
  const r = rep.results.find((x) => x.id === id);
  if (!r) throw new Error(`no result for ${id}`);
  return r;
};

describe('official FOCUS 1.5 requirements model', () => {
  it('carries the active rules of all four modelled datasets from the spec repo', () => {
    expect(REQUIREMENTS_MODEL_RULE_COUNT).toBe(1249);
  });

  it('reads units the way the official validator does', () => {
    for (const ok of ['GB', 'Tokens', 'API Request', 'GB-Hours', 'Request-Tokens', '1000000 Tokens', 'GB/Hour', 'Requests/3 Months', '1000 GB-Hours'])
      expect(isFocusUnit(ok), ok).toBe(true);
    for (const bad of ['', ' GB', 'GB ', 'GB/hour', 'Tokens/Hours', '1,000 Tokens', 'GB-Hour', '$', 'Requests/3 Month'])
      expect(isFocusUnit(bad), bad).toBe(false);
  });

  it('every official Cost and Usage example passes every rule it can check, with the conditions it suggests', () => {
    const files = readdirSync(FIX).filter((f) => f.endsWith('.csv') && !f.startsWith('sku_price') && !f.startsWith('aura') && !f.startsWith('contract') && !f.startsWith('invoice_detail'));
    expect(files.length).toBe(8);
    for (const f of files) {
      const rep = conformance(analyseFocusAnyCsv(readFileSync(join(FIX, f), 'utf8')));
      const s = summariseConformance(rep, new Set(suggestedConditions(rep)));
      expect(s.checked, f).toBeGreaterThan(150);
      expect(s.errors + s.warnings, f).toBe(0);
    }
  });

  it('FiceCal’s own samples pass too, apart from the model’s known interval gap', () => {
    const expected: Record<string, string[]> = {
      'focus-1.5-sample.csv': [],
      'focus-1.5-contract-commitment-sample.csv': ['CCT-ContractCommitmentFulfillmentInterval-C-003-M'],
      'focus-1.5-invoice-detail-sample.csv': [],
      'focus-1.5-billing-period-sample.csv': [],
    };
    for (const [f, want] of Object.entries(expected)) {
      const rep = conformance(analyseFocusAnyCsv(readFileSync(join(SAMPLES, f), 'utf8')));
      const declared = new Set(suggestedConditions(rep));
      const failed = rep.results.filter((r) => effectiveStatus(r, declared) === 'fail');
      expect(failed.map((r) => r.id), f).toEqual(want);
      expect(failed.every((r) => r.note), f).toBe(true);
    }
  });

  it('finds that the official Contract Commitment examples use interval names the model does not allow', () => {
    // The column page lists "Annual" and "Full Period"; the requirements model lists "Annually" and "Total Term".
    const rep = conformance(analyseFocusAnyCsv(readFileSync(join(FIX, 'contract_commitment_scenario_1.csv'), 'utf8')));
    const declared = new Set(suggestedConditions(rep));
    expect(declared.has('IncludesContractCommitments')).toBe(true);
    const failed = rep.results.filter((r) => effectiveStatus(r, declared) === 'fail');
    expect(failed.map((r) => r.id)).toEqual(['CCT-ContractCommitmentFulfillmentInterval-C-003-M']);
    expect(failed[0]!.examples.map((e) => e.value)).toEqual(['Full Period', 'Annual']);
  });

  it('reports broken rows with their row numbers', () => {
    const text = readFileSync(join(FIX, 'per_token_ai_model_api.csv'), 'utf8');
    const [header, ...body] = rows(text);
    const col = (name: string) => header!.indexOf(name);
    body[0]![col('BillingCurrency')] = 'XYZ';
    body[1]![col('ListCost')] = '999';
    body[1]![col('BilledCost')] = '999';
    const csv = [header!, ...body].map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');
    const rep = check('CostAndUsage', csv);
    expect(rule(rep, 'CAU-BillingCurrency-C-006-M')).toMatchObject({ status: 'fail', violations: 1, examples: [{ row: 1, value: 'XYZ' }] });
    expect(rule(rep, 'CAU-ListCost-C-011-C')).toMatchObject({ status: 'fail', violations: 1 });
    expect(rule(rep, 'CAU-ListCost-C-011-C').examples[0]!.row).toBe(2);
  });

  it('checks one-to-one relations across the whole file', () => {
    const text = readFileSync(join(FIX, 'multi_model_usage.csv'), 'utf8');
    const [header, ...body] = rows(text);
    body[0]![header!.indexOf('ServiceCategory')] = 'Compute';
    const rep = check('CostAndUsage', [header!, ...body].map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n'));
    const r = rule(rep, 'CAU-ServiceName-C-005-C');
    expect(r.status).toBe('fail');
    expect(r.violations).toBe(1);
    expect(r.examples[0]!.value).toMatch(/more than 1 distinct/);
  });

  it('keeps gated rules out until their condition is declared, and skips checks on absent columns', () => {
    const rep = conformance(analyseFocusAnyCsv(readFileSync(join(FIX, 'per_token_ai_model_api.csv'), 'utf8')));
    const regions = rep.results.filter((r) => r.gate.includes('IncludesRegions'));
    expect(regions.length).toBeGreaterThan(0);
    expect(regions.every((r) => effectiveStatus(r, new Set()) === 'not-applicable')).toBe(true);
    // RegionId is not in this file: declaring the condition turns its presence rule into a failure.
    const declared = new Set([...suggestedConditions(rep), 'IncludesRegions']);
    expect(regions.some((r) => effectiveStatus(r, declared) === 'fail' && r.text.includes('RegionId'))).toBe(true);
    expect(regions.some((r) => r.status === 'missing-column')).toBe(true);
    // Requester columns are present, so the file suggests IncludesRequesterAttribution.
    expect(rep.conditions.find((c) => c.id === 'IncludesRequesterAttribution')!.evidence).toContain('PrincipalId');
  });

  it('marks rules that need judgement or JSON Schema as not machine-checked', () => {
    const rep = conformance(analyseFocusAnyCsv(readFileSync(join(FIX, 'contract_commitment_scenario_1.csv'), 'utf8')));
    expect(rep.results.filter((r) => r.status === 'dynamic').length).toBe(37);
    expect(rep.results.filter((r) => r.status === 'not-checked').every((r) => /JSON Schema/.test(r.note ?? ''))).toBe(true);
  });
});
