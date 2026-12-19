// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExpertReview } from '../src/screens/ExpertReview';
import { readText } from '../src/lib/readText';
import { CRITERIA, LAYERS, emptyResponse, sealResponse, type ReviewResponse } from '../src/lib/review';

let downloads: { name: string; blob: Blob }[] = [];

beforeEach(() => {
  window.localStorage.clear();
  downloads = [];
  let last: Blob | null = null;
  URL.createObjectURL = vi.fn((b: Blob) => ((last = b), 'blob:x'));
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, blob: last! });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function response(code: string, rating: number): Promise<ReviewResponse> {
  const r = emptyResponse('2026-12-19T10:00:00.000Z', '0.1.0');
  r.consent = true;
  r.participant.code = code;
  r.participant.discipline = 'Information security';
  for (const l of LAYERS) for (const c of CRITERIA) r.layers[l.id].ratings[c.id] = rating;
  r.sus = Array(10).fill(3);
  return sealResponse(r);
}
const jsonFile = (o: unknown, name: string) => new File([JSON.stringify(o)], name, { type: 'application/json' });

describe('<ExpertReview /> panel member', () => {
  it('needs consent and a code before it downloads, then saves a sealed file', async () => {
    const u = userEvent.setup();
    render(<ExpertReview />);
    await u.click(screen.getByRole('button', { name: 'Download my answers' }));
    expect(screen.getByText(/tick the consent box/i)).toBeTruthy();
    expect(downloads).toHaveLength(0);

    await u.click(screen.getByRole('checkbox', { name: /I agree/i }));
    await u.click(screen.getByRole('button', { name: 'Download my answers' }));
    expect(screen.getByText(/enter the participant code/i)).toBeTruthy();

    await u.type(screen.getByLabelText('Participant code'), 'P07');
    const relevance = screen.getAllByRole('group', { name: /^Relevance:/ })[0]!;
    await u.click(within(relevance).getByRole('radio', { name: /^4/ }));
    await u.click(screen.getByRole('button', { name: 'Download my answers' }));

    expect(await screen.findByText(/Downloaded\. Fingerprint/)).toBeTruthy();
    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.name).toMatch(/^ficecal-review-P07-[0-9a-f]{8}\.json$/);
    const saved = JSON.parse(await readText(downloads[0]!.blob)) as ReviewResponse;
    expect(saved.participant.code).toBe('P07');
    expect(saved.layers.L1.ratings.relevance).toBe(4);
    expect(saved.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('keeps a draft in this browser across reloads', async () => {
    const u = userEvent.setup();
    render(<ExpertReview />);
    await u.type(screen.getByLabelText('Participant code'), 'P08');
    cleanup();
    render(<ExpertReview />);
    expect((screen.getByLabelText('Participant code') as HTMLInputElement).value).toBe('P08');
  });
});

describe('<ExpertReview /> researcher', () => {
  it('loads answer files, checks fingerprints and shows validity results', async () => {
    const u = userEvent.setup();
    render(<ExpertReview />);
    await u.click(screen.getByRole('button', { name: 'I am the researcher' }));
    const a = await response('P01', 4);
    const b = await response('P02', 3);
    const tampered = { ...(await response('P03', 4)) };
    tampered.layers.L1.ratings.relevance = 1;
    await u.upload(screen.getByLabelText('Choose answer files'), [
      jsonFile(a, 'a.json'), jsonFile(b, 'b.json'), jsonFile(tampered, 'c.json'), new File(['nope'], 'd.json'),
    ]);
    expect(await screen.findByText(/3 responses loaded: P01, P02, P03/)).toBeTruthy();
    expect(screen.getByText(/does not match for P03/)).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/d\.json: This file is not JSON/);
    expect(screen.getByRole('heading', { name: 'Panel summary' })).toBeTruthy();
    expect(screen.getAllByText('excellent').length).toBeGreaterThan(0);

    await u.click(screen.getByRole('button', { name: 'Download all answers as CSV' }));
    expect(downloads[0]!.name).toBe('ficecal-review-panel-3.csv');
    expect(await readText(downloads[0]!.blob)).toMatch(/^participant,discipline/);
  });
});
