// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { InvestmentCase } from '../src/screens/InvestmentCase';

afterEach(cleanup);

describe('<InvestmentCase />', () => {
  it('opens on Table 2 with the answer first', () => {
    render(<InvestmentCase />);
    expect(screen.getByText('B: Augment and redeploy gives the better return')).toBeTruthy();
    expect(screen.getByRole('figure', { name: /return on investment/i })).toBeTruthy();
  });

  it('lowering realisation to 50% shows Option A losing money', () => {
    render(<InvestmentCase />);
    fireEvent.change(screen.getByLabelText(/Share of planned automation savings/), { target: { value: '50' } });
    const row = screen.getByRole('rowheader', { name: 'ROI' }).closest('tr')!;
    expect(row.textContent).toContain('-22%');
    expect(row.textContent).toContain('53%');
  });
});
