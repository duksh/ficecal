// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { sealScenario, ENGINE_VERSION, SCENARIO_SCHEMA_VERSION } from '@ficecal/engine';
import { BoardPack } from '../src/screens/BoardPack';
import { TABLE2_INPUTS } from '../src/lib/investment';

afterEach(cleanup);

describe('<BoardPack />', () => {
  it('opens on the worked example with the answer, five layers and the audit log', async () => {
    render(<BoardPack />);
    expect(await screen.findByText(/^Yes, with conditions: B: Augment and redeploy books MUR 66\.8 million/)).toBeTruthy();
    for (const l of ['Agentic AI governance', 'Cloud-enabled delivery', 'AI-enhanced FinOps loop', 'Sustainability and compliance', 'Executive accountability'])
      expect(screen.getByText(l)).toBeTruthy();
    expect(screen.getByText('Not measured')).toBeTruthy();
    expect(screen.getAllByText('Verified')).toHaveLength(3);
    expect(screen.getByText(/Pack fingerprint/)).toBeTruthy();
  });

  it('attesting the Layer 1 controls turns governance to Holds', async () => {
    const u = userEvent.setup();
    render(<BoardPack />);
    await screen.findByText(/Yes, with conditions/);
    const row = () => screen.getByText('Agentic AI governance').closest('tr')!;
    expect(within(row()).getByText('Does not hold')).toBeTruthy();
    for (const cb of screen.getAllByRole('checkbox')) await u.click(cb);
    expect(within(row()).getByText('Holds')).toBeTruthy();
  });

  it('replaces the examples with your files and flags a changed one', async () => {
    const u = userEvent.setup();
    render(<BoardPack />);
    await screen.findByText(/Yes, with conditions/);
    const s = await sealScenario<Record<string, unknown>>({
      schemaVersion: SCENARIO_SCHEMA_VERSION, engineVersion: ENGINE_VERSION, title: 'Investment Case: my plan', createdAt: '2026-12-18T10:00:00.000Z',
      currency: 'MUR', inputs: { screen: 'investment-case', realisation: 0.5, ...TABLE2_INPUTS },
    });
    const changed = { ...s, title: 'Investment Case: edited', createdAt: '2026-12-18T11:00:00.000Z' };
    await u.upload(screen.getByLabelText('Add scenario files'), [
      new File([JSON.stringify(s)], 'mine.json', { type: 'application/json' }),
      new File([JSON.stringify(changed)], 'edited.json', { type: 'application/json' }),
    ]);
    expect(await screen.findByText(/^Yes, with conditions: .* at 50% benefit realisation/)).toBeTruthy();
    expect(screen.getByText(/2 files loaded/)).toBeTruthy();
    expect(screen.getByText('Changed after saving')).toBeTruthy();
    expect(screen.getAllByText('Not measured')).toHaveLength(3); // no use-case file of yours yet: L2, L3, L4
  });
});
