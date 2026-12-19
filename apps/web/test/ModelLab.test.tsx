// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { sealScenario } from '@ficecal/engine';
import { ModelLab } from '../src/screens/ModelLab';
import { TABLE2_INPUTS } from '../src/lib/investment';

afterEach(cleanup);

describe('<ModelLab />', () => {
  it('shows a tornado, Monte Carlo percentiles and the register for option B', () => {
    render(<ModelLab />);
    expect(screen.getByRole('figure', { name: /change when each input moves/i })).toBeTruthy();
    expect(screen.getByText('Pessimistic (P10)')).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'Value of people working with AI' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'ai.tokenShareOfTCA' })).toBeTruthy();
  });

  it('switches to the AI Use-Case Check study', () => {
    render(<ModelLab />);
    fireEvent.change(screen.getByLabelText('Result'), { target: { value: 'use-case' } });
    expect(screen.getByRole('rowheader', { name: 'AI success rate' })).toBeTruthy();
  });

  it('verifies a sealed scenario file and flags a tampered one', async () => {
    const sealed = await sealScenario({ schemaVersion: '1.0.0', engineVersion: '0.1.0', title: 'Test case', createdAt: '2026-12-19T00:00:00Z', currency: 'MUR',
      inputs: { screen: 'investment-case', realisation: 0.5, ...TABLE2_INPUTS } });
    render(<ModelLab />);
    const input = screen.getByLabelText('Load scenario file');
    await userEvent.upload(input, new File([JSON.stringify(sealed)], 's.json', { type: 'application/json' }));
    expect((await screen.findByText(/Fingerprint verified/)).textContent).toContain('Test case');
    const tampered = { ...sealed, inputs: { ...sealed.inputs, realisation: 0.9 } };
    await userEvent.upload(input, new File([JSON.stringify(tampered)], 't.json', { type: 'application/json' }));
    expect(await screen.findByText(/does NOT match/)).toBeTruthy();
  });
});
