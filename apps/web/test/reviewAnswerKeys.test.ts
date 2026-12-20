import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyseFocusAnyCsv, fulfilment } from '@ficecal/focus';
import { TASKS } from '../src/lib/review';
import { EXAMPLE_INPUTS, evaluateUseCase } from '../src/lib/useCase';
import { TABLE2_INPUTS, evaluateInvestment } from '../src/lib/investment';

const task = (id: string) => TASKS.find((t) => t.id === id)!;
const key = (id: string) => task(id).check.options[task(id).check.correct]!;
const sample = (f: string) => analyseFocusAnyCsv(readFileSync(resolve(__dirname, '../public/samples', f), 'utf8'));

/**
 * The expert-review tasks have an answer key. These tests tie each key to what
 * FiceCal actually shows, so a change to an example or sample cannot silently
 * make a panellist's correct answer score as wrong.
 */
describe('expert-review answer keys match the app', () => {
  it('task 1: the first suggested improvement is the success rate', () => {
    expect(key('t1')).toBe('Improve the AI success rate');
    expect(evaluateUseCase(EXAMPLE_INPUTS).actions[0]!.id).toBe('quality');
  });

  it('task 2: the one commitment behind pace is the prepaid token pack', () => {
    const usage = sample('focus-1.5-sample.csv');
    const cc = sample('focus-1.5-contract-commitment-sample.csv');
    if (usage.dataset !== 'cost-and-usage' || cc.dataset !== 'contract-commitment') throw new Error('wrong sample');
    const rows = fulfilment(cc.commitments, usage.contractApplied, usage.lastChargePeriodEnd);
    const behind = rows.filter((r) => r.status === 'behind' || r.status === 'ended-short');
    expect(behind).toHaveLength(1);
    const name = behind[0]!.commitment.description;
    expect(name).toMatch(/^Prepaid Solora token pack/);
    expect(name.startsWith(key('t2'))).toBe(true);
  });

  it('task 3: Option B has the higher workforce-adjusted ROI at full realisation', () => {
    const r = evaluateInvestment(TABLE2_INPUTS, 1);
    expect(r.b.at.roi).toBeGreaterThan(r.a.at.roi);
    expect(key('t3')).toBe('B: Augment and redeploy');
  });

  it('task 4: "Faster code review" is Reported because no ledger line is named and Finance has not attested it', async () => {
    const { evaluateClaim } = await import('@ficecal/engine');
    const claim = TABLE2_INPUTS.valueClaims!.find((c) => c.name === 'Faster code review')!;
    const r = evaluateClaim(claim);
    expect(r.status).toBe('Reported');
    expect(r.value).toBeGreaterThan(0);
    expect(r.reasons.join(' ')).toMatch(/No ledger line/);
    expect(r.reasons.join(' ')).toMatch(/not attested/);
    expect(r.reasons.join(' ')).not.toMatch(/estimates|Quality Floor/);
    expect(key('t4')).toBe('No ledger line is named and Finance has not attested it');
  });
});
