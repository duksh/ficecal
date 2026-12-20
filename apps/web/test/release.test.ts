import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FICECAL_RELEASE } from '../src/lib/release';
import { emptyResponse, panelToMarkdown } from '../src/lib/review';

describe('frozen panel release', () => {
  it('matches the root package.json version', () => {
    const pkg = JSON.parse(readFileSync(resolve(__dirname, '../../../package.json'), 'utf8')) as { version: string };
    expect(FICECAL_RELEASE).toBe(pkg.version);
  });
  it('the thesis tables name the release(s) the answers came from', () => {
    const a = { ...emptyResponse('2027-01-01T00:00:00.000Z', FICECAL_RELEASE), participant: { code: 'P01', discipline: 'finops', experience: '5-10', sector: '' } };
    const b = { ...a, appVersion: '2.0.0-panel.2', participant: { ...a.participant, code: 'P02' } };
    expect(panelToMarkdown([a])).toContain(`FiceCal release ${FICECAL_RELEASE}.`);
    expect(panelToMarkdown([a, b])).toContain(`FiceCal releases ${FICECAL_RELEASE}, 2.0.0-panel.2.`);
  });
});
