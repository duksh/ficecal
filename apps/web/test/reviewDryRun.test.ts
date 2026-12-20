import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { ICVI_KEEP, analysePanel, panelToMarkdown, parseResponse, responsesToCsv, verifyResponse } from '../src/lib/review';

const DIR = resolve(__dirname, 'fixtures/review-dry-run');
const load = () => readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().map((f) => parseResponse(readFileSync(resolve(DIR, f), 'utf8')));

/** The Activity 3 dry run: eight synthetic panellists (scripts/make-review-dryrun.ts), analysed end to end. */
describe('expert panel dry run', () => {
  it('reads all eight synthetic files and every fingerprint matches', async () => {
    const rs = load();
    expect(rs.map((r) => r.participant.code)).toEqual(['DRY-01', 'DRY-02', 'DRY-03', 'DRY-04', 'DRY-05', 'DRY-06', 'DRY-07', 'DRY-08']);
    for (const r of rs) expect(await verifyResponse(r), r.participant.code).toBe(true);
    expect(rs.every((r) => r.participant.sector === 'Synthetic dry run')).toBe(true);
  });

  it('finds the weak spots built into the dry run', () => {
    const a = analysePanel(load());
    expect(a.n).toBe(8);
    expect(a.disciplines).toEqual({ FinOps: 2, 'IT service management': 2, 'Enterprise architecture': 2, 'Information security': 2 });
    expect(a.validity.L4.security.index!).toBeLessThan(ICVI_KEEP);
    expect(a.validity.L3.relevance.index!).toBeGreaterThanOrEqual(ICVI_KEEP);
    expect(a.coso.L2.confirm.yes).toBeLessThan(a.coso.L2.confirm.n);
    expect(a.tasks.t2.correct.yes).toBe(6);
    expect(a.crossCutting.wtcv.placement['own-layer']).toBe(2);
  });

  it('writes thesis tables with a keep-or-revise decision for every item', () => {
    const rs = load();
    const md = panelToMarkdown(rs, analysePanel(rs), '2027-01-20T00:00:00.000Z');
    expect(md).toMatch(/^# FiceCal expert panel results/);
    expect(md).toMatch(/\| L4 Sustainability and Compliance Overlay \| Security controls \| \d+ \| \d+ \| 0\.\d\d \| -?\d\.\d\d \| \w+ \| Revise \|/);
    expect(md).toContain('Items flagged for revision: ');
    expect(md).toContain('- **DRY-02:** Workforce effects are big enough to deserve their own layer.');
    expect((md.match(/^\| L\d .* \| (Keep|Revise|no ratings) \|$/gm) ?? []).length).toBe(30);
  });

  it('keeps free text from breaking a Markdown table or a spreadsheet', () => {
    const [r] = load();
    r!.open.missing = '=HYPERLINK("x") | line\nbreak \\| end';
    const md = panelToMarkdown([r!]);
    expect(md).toContain('=HYPERLINK("x") \\| line break \\\\\\| end');
    expect(responsesToCsv([r!])).toContain(`"'=HYPERLINK(""x"") | line\nbreak \\| end"`);
  });
});

describe('instrument 1.2 reads 1.1 responses', () => {
  it('a 1.1.0 file has no task 4: it still verifies, analyses and exports, with task 4 blank', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const dir = resolve(__dirname, 'fixtures/review-dry-run');
    const r = parseResponse(readFileSync(resolve(dir, readdirSync(dir)[0]!), 'utf8'));
    expect(r.version).toBe('1.1.0');
    expect(r.tasks.t4).toBeUndefined();
    expect(await verifyResponse(r)).toBe(true);
    expect(analysePanel([r]).tasks.t4.completed.n).toBe(0);
    expect(responsesToCsv([r])).toMatch(/,task,t4\.outcome,\n/);
  });
});
