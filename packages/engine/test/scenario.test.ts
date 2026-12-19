import { describe, it, expect } from 'vitest';
import { canonicalJson, sealScenario, verifyScenario, ENGINE_VERSION, SCENARIO_SCHEMA_VERSION } from '../src';

const draft = {
  schemaVersion: SCENARIO_SCHEMA_VERSION,
  engineVersion: ENGINE_VERSION,
  title: 'Table 2 Option B',
  createdAt: '2026-12-19T00:00:00Z',
  currency: 'MUR',
  inputs: { b: 2, a: 1 },
};

describe('scenario files', () => {
  it('canonical JSON ignores key order', () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: 0 }] })).toBe(canonicalJson({ a: [2, { c: 0, d: 1 }], b: 1 }));
  });
  it('seal → verify passes; any edit is detected', async () => {
    const s = await sealScenario(draft);
    expect(s.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyScenario(s)).toBe(true);
    expect(await verifyScenario({ ...s, inputs: { a: 1, b: 3 } })).toBe(false);
  });
});
