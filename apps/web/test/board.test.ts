import { describe, it, expect } from 'vitest';
import { sealScenario, ENGINE_VERSION, SCENARIO_SCHEMA_VERSION } from '@ficecal/engine';
import { DEFAULT_POLICY, auditChain, buildPack, exampleScenarios, latest, readScenario } from '../src/lib/board';
import { EXAMPLE_INPUTS } from '../src/lib/useCase';
import { TABLE2_INPUTS } from '../src/lib/investment';

const allControls = { autonomy: true, escalation: true, bias: true };

async function file(screen: string, inputs: object, createdAt: string, previousHash?: string) {
  const s = await sealScenario<Record<string, unknown>>({
    schemaVersion: SCENARIO_SCHEMA_VERSION, engineVersion: ENGINE_VERSION, title: `${screen} ${createdAt}`, createdAt, currency: 'MUR',
    inputs: { screen, ...inputs }, ...(previousHash ? { previousHash } : {}),
  });
  return readScenario(`${screen}.json`, JSON.stringify(s));
}

describe('board pack: examples', () => {
  it('have fixed fingerprints, so the example pack fingerprint is stable', async () => {
    const [a, b] = await Promise.all([exampleScenarios(), exampleScenarios()]);
    expect(a.map((s) => s.envelope.hash)).toEqual(b.map((s) => s.envelope.hash));
    expect((await auditChain(a)).head).toBe((await auditChain(b)).head);
  });

  it('reproduce Table 2: reported 120 vs bookable 66.75 (Option B), 5 layers with stated statuses', async () => {
    const pack = buildPack(await exampleScenarios(), DEFAULT_POLICY);
    expect(pack.value!.reported).toBeCloseTo(120, 9); // naive: 180 savings − 60 platform
    expect(pack.value!.booked).toBeCloseTo(66.75, 9); // B: 150 − 83.25
    expect(pack.layers.map((l) => [l.id, l.status])).toEqual([
      ['L1', 'fails'], // nothing attested yet
      ['L2', 'holds'],
      ['L3', 'holds'],
      ['L4', 'not-measured'], // the example has no energy figure
      ['L5', 'holds'], // B stays positive at 50% realisation
    ]);
    expect(pack.answer).toMatch(/^Yes, with conditions: B: Augment and redeploy books MUR 66\.8 million net over 5 years at 100%/);
    expect(pack.answer).toMatch(/against MUR 120\.0 million/);
  });

  it('Option A depends on realisation; full attestation and a carbon budget change the statuses', async () => {
    const ex = await exampleScenarios();
    const uc = await file('ai-use-case-check', { ...EXAMPLE_INPUTS, carbon: { ...EXAMPLE_INPUTS.carbon!, energyWhPerTask: 6 * 0.24, energySource: 'test' } }, '2026-12-19T12:00:00.000Z');
    const pack = buildPack([...ex, uc], { ...DEFAULT_POLICY, option: 'a', controls: allControls, carbonKgPerMonth: 1e9 });
    const st = Object.fromEntries(pack.layers.map((l) => [l.id, l.status]));
    expect(st).toEqual({ L1: 'holds', L2: 'holds', L3: 'holds', L4: 'holds', L5: 'depends' });
    expect(pack.layers[4]!.kpi).toMatch(/WA-ROI 57% at 100% realisation, -22% at 50%/);
    const tight = buildPack([...ex, uc], { ...DEFAULT_POLICY, carbonKgPerMonth: 0 });
    expect(tight.layers[3]!.status).toBe('fails');
    const noTarget = buildPack([...ex, uc], DEFAULT_POLICY);
    expect(noTarget.layers[3]!.status).toBe('no-target');
    expect(noTarget.assumptions.some((a) => a.label === 'Energy per task')).toBe(true);
  });

  it('a short payback limit makes delivery fail or depend', async () => {
    const pack = buildPack(await exampleScenarios(), { ...DEFAULT_POLICY, paybackMonths: 1 });
    expect(['fails', 'depends']).toContain(pack.layers[1]!.status);
  });
});

describe('board pack: files and audit chain', () => {
  it('uses the newest verified file of each kind and never a tampered one', async () => {
    const old = await file('investment-case', { ...TABLE2_INPUTS, realisation: 1 }, '2026-12-01T00:00:00.000Z');
    const newer = await file('investment-case', { ...TABLE2_INPUTS, realisation: 0.5 }, '2026-12-10T00:00:00.000Z', old.envelope.hash);
    const forged = structuredClone(await file('investment-case', { ...TABLE2_INPUTS, realisation: 1 }, '2026-12-15T00:00:00.000Z'));
    forged.envelope.inputs.platformBuild = 0;
    const re = await readScenario('forged.json', JSON.stringify(forged.envelope));
    expect(re.verified).toBe(false);
    expect(latest([old, newer, re], 'investment-case')).toBe(newer);
    expect(buildPack([old, newer, re], DEFAULT_POLICY).value!.realisation).toBe(0.5);
  });

  it('chains versions: links, gaps, and a head that changes with any edit or removal', async () => {
    const v1 = await file('investment-case', { ...TABLE2_INPUTS, realisation: 1 }, '2026-12-01T00:00:00.000Z');
    const v2 = await file('investment-case', { ...TABLE2_INPUTS, realisation: 0.8 }, '2026-12-02T00:00:00.000Z', v1.envelope.hash);
    const orphan = await file('investment-case', { ...TABLE2_INPUTS, realisation: 0.7 }, '2026-12-03T00:00:00.000Z', 'f'.repeat(64));
    const full = await auditChain([orphan, v2, v1]);
    expect(full.entries.map((e) => e.link)).toEqual(['first', 'linked', 'gap']);
    expect(full.entries.at(-1)!.chain).toBe(full.head);
    expect((await auditChain([v1, v2])).head).not.toBe(full.head);
    expect((await auditChain([v1, v2, orphan])).head).toBe(full.head); // order of loading does not matter
  });

  it('rejects files that are not use-case, investment or evidence files', async () => {
    await expect(readScenario('x.json', 'nope')).rejects.toThrow(/not JSON/);
    await expect(readScenario('x.json', '{"inputs":{"screen":"other"}}')).rejects.toThrow(/AI Use-Case Check, the Investment Case or the Evidence screen/);
  });
});


describe('board pack: value claims', () => {
  it('example investment carries three claims; one is bookable', async () => {
    const pack = buildPack(await exampleScenarios(), { ...DEFAULT_POLICY, controls: allControls });
    expect(pack.claims).not.toBeNull();
    expect(pack.claims!.claims.map((c) => c.status)).toEqual(['Reported', 'Booked', 'Reported']);
    // 35×10,400 − 83,200 = 280,800 min × 500/60 = 2,340,000; contract 2,600,000; incidents 1,500,000
    expect(pack.claims!.reported).toBeCloseTo(2_340_000 + 2_600_000 + 1_500_000, 4);
    expect(pack.claims!.booked).toBeCloseTo(2_600_000, 4);
  });
  it('older investment files without claims still build, with no claims section', async () => {
    const { valueClaims: _v, ...old } = TABLE2_INPUTS;
    const pack = buildPack([await file('investment-case', { ...old, realisation: 1 }, '2026-12-01T00:00:00.000Z')], DEFAULT_POLICY);
    expect(pack.claims).toBeNull();
    expect(pack.value).not.toBeNull();
  });
});

describe('board pack: VEST evidence', () => {
  it('the example evidence feeds Layer 3 and Layer 5 with measured figures', async () => {
    const pack = buildPack(await exampleScenarios(), DEFAULT_POLICY);
    expect(pack.evidence?.booked).toBe(1);
    expect(pack.evidence?.claims).toBe(3);
    const l3 = pack.layers.find((l) => l.id === 'L3')!;
    expect(l3.kpi).toMatch(/Measured \(VEST\): support-assistant USD 2\.18 per qualified outcome, scrap 17%\./);
    expect(pack.layers.find((l) => l.id === 'L5')!.kpi).toMatch(/Measured: 1 of 3 value claims hold as Booked\./);
  });

  it('with evidence alone, Layer 3 is measured but has no target', async () => {
    const ev = (await exampleScenarios()).filter((s) => s.screen === 'vest-evidence');
    const l3 = buildPack(ev, DEFAULT_POLICY).layers.find((l) => l.id === 'L3')!;
    expect(l3.status).toBe('no-target');
    expect(l3.kpi).toMatch(/^Measured \(VEST\)/);
  });

  it('a damaged evidence file is left out without breaking the pack', async () => {
    const bad = await file('vest-evidence', { tables: { cost: 'oops' } }, '2026-12-20T00:00:00.000Z');
    const pack = buildPack([bad], DEFAULT_POLICY);
    expect(pack.evidence).toBeNull();
    expect(pack.layers.find((l) => l.id === 'L3')!.status).toBe('not-measured');
  });
});
