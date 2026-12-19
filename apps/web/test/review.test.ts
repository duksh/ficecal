import { describe, it, expect } from 'vitest';
import {
  INSTRUMENT_ID, LAYERS, CRITERIA, TASKS, analysePanel, emptyResponse, parseResponse, progress,
  responsesToCsv, sealResponse, validCode, verifyResponse, type ReviewResponse,
} from '../src/lib/review';

/** A response where every layer criterion gets `rating`, task checks are right, SUS all neutral (3 → score 50). */
function filled(code: string, rating: number | null, opts: Partial<{ coso: boolean; check: number; outcome: 'completed' | 'partly' }> = {}): ReviewResponse {
  const r = emptyResponse('2026-12-19T10:00:00.000Z', '0.1.0');
  r.consent = true;
  r.participant = { code, discipline: 'FinOps', experience: '6 to 10 years', sector: '' };
  for (const t of TASKS) r.tasks[t.id] = { outcome: opts.outcome ?? 'completed', check: opts.check ?? t.check.correct, ease: 6, comment: '' };
  for (const l of LAYERS) {
    for (const c of CRITERIA) r.layers[l.id].ratings[c.id] = rating;
    r.layers[l.id].cosoConfirm = opts.coso ?? true;
    if (opts.coso === false) r.layers[l.id].cosoAlternative = ['Financial'];
  }
  r.crossCutting.security = { relevance: 4, placement: 'cross-cutting', comment: '' };
  r.crossCutting.wtcv = { relevance: 3, placement: 'own-layer', comment: '' };
  r.fiveLayers.agreement = 4;
  r.sus = Array(10).fill(3);
  return r;
}

describe('expert review: form helpers', () => {
  it('starts empty and counts answered items', () => {
    const r = emptyResponse();
    const [done, total] = progress(r);
    expect(done).toBe(0);
    // 3 tasks × 3 + 5 layers × (6 criteria + COSO) + 2 cross-cutting × 2 + 1 structure + 10 SUS
    expect(total).toBe(9 + 35 + 4 + 1 + 10);
    expect(progress(filled('P01', 4))[0]).toBe(total);
  });

  it('accepts short codes, rejects names and e-mails', () => {
    expect(validCode('P07')).toBe(true);
    expect(validCode('EXP-12')).toBe(true);
    expect(validCode('')).toBe(false);
    expect(validCode('jane@corp.mu')).toBe(false);
    expect(validCode('Jane Doe')).toBe(false);
    expect(validCode('ABCDEFGHIJKLM')).toBe(false);
  });
});

describe('expert review: sealing', () => {
  it('seals with a fingerprint that detects later edits', async () => {
    const sealed = await sealResponse(filled('P01', 4), '2026-12-19T11:00:00.000Z');
    expect(sealed.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(sealed.submittedAt).toBe('2026-12-19T11:00:00.000Z');
    expect(await verifyResponse(sealed)).toBe(true);
    const tampered = structuredClone(sealed);
    tampered.layers.L3.ratings.relevance = 1;
    expect(await verifyResponse(tampered)).toBe(false);
    expect(await verifyResponse({ ...sealed, hash: undefined })).toBe(false);
  });

  it('round-trips through JSON and survives re-sealing', async () => {
    const sealed = await sealResponse(filled('P02', 3));
    const back = parseResponse(JSON.stringify(sealed));
    expect(await verifyResponse(back)).toBe(true);
    const again = await sealResponse(back, sealed.submittedAt);
    expect(again.hash).toBe(sealed.hash);
  });

  it('rejects files that are not responses to this instrument', () => {
    expect(() => parseResponse('not json')).toThrow(/not JSON/);
    expect(() => parseResponse('{"instrument":"other"}')).toThrow(/not a FiceCal expert-review/);
    expect(() => parseResponse(JSON.stringify({ instrument: INSTRUMENT_ID, version: '2.0.0' }))).toThrow(/version 2\.0\.0/);
    expect(parseResponse(JSON.stringify({ ...emptyResponse(), version: '1.4.0' })).version).toBe('1.4.0');
  });
});

describe('expert review: panel analysis', () => {
  it('computes I-CVI, modified kappa and S-CVI/Ave', () => {
    // Six experts: five rate 4, one rates 2 → I-CVI 5/6, the Polit, Beck & Owen (2007) worked example.
    const panel = [...['P1', 'P2', 'P3', 'P4', 'P5'].map((c) => filled(c, 4)), filled('P6', 2)];
    const a = analysePanel(panel);
    expect(a.n).toBe(6);
    const v = a.validity.L1.relevance;
    expect(v.index).toBeCloseTo(5 / 6, 6);
    expect(v.kappa).toBeCloseTo(0.82, 2);
    expect(v.rating).toBe('excellent');
    expect(a.scale.relevance).toBeCloseTo(5 / 6, 6);
    expect(a.disciplines).toEqual({ FinOps: 6 });
  });

  it("leaves out \"can't judge\" from the validity index", () => {
    const a = analysePanel([filled('P1', 4), filled('P2', 3), filled('P3', null)]);
    expect(a.validity.L2.rigour.n).toBe(2);
    expect(a.validity.L2.rigour.index).toBe(1);
  });

  it('summarises COSO, cross-cutting, tasks, structure and SUS', () => {
    const a = analysePanel([filled('P1', 4), filled('P2', 3, { coso: false, check: 3, outcome: 'partly' })]);
    expect(a.coso.L3.confirm.share).toBe(0.5);
    expect(a.coso.L3.alternatives).toEqual({ Financial: 1 });
    expect(a.crossCutting.wtcv.placement).toEqual({ 'own-layer': 2 });
    expect(a.crossCutting.security.relevance.index).toBe(1);
    expect(a.tasks.t1.completed.share).toBe(0.5);
    expect(a.tasks.t1.correct.share).toBe(0.5);
    expect(a.tasks.t1.ease.mean).toBe(6);
    expect(a.fiveLayers.mean).toBe(4);
    expect(a.sus.mean).toBe(50);
  });
});

describe('expert review: CSV export', () => {
  it('writes one row per expert and item, with formula-safe text', () => {
    const r = filled('P1', 4);
    r.open.other = '=HYPERLINK("http://x")';
    r.open.missing = 'cost, "and" carbon';
    const csv = responsesToCsv([r]);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('participant,discipline,experience,section,item,value');
    expect(lines).toContain('P1,FinOps,6 to 10 years,layer,L1.relevance,4');
    expect(lines).toContain('P1,FinOps,6 to 10 years,sus,sus_score,50');
    expect(lines).toContain(`P1,FinOps,6 to 10 years,open,other,"'=HYPERLINK(""http://x"")"`);
    expect(lines).toContain('P1,FinOps,6 to 10 years,open,missing,"cost, ""and"" carbon"');
    // 3 tasks × 4 + 5 layers × 9 + 2 × 3 + 2 + 11 SUS + 3 open
    expect(lines.length - 1).toBe(12 + 45 + 6 + 2 + 11 + 3);
  });
});
