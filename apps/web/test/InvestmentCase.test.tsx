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

  it('shows value claims: reported vs bookable, and a claim becomes Booked once it is booked to a ledger line and attested', () => {
    render(<InvestmentCase />);
    expect(screen.getByRole('heading', { name: /Value claims: what can Finance book/ })).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Claims' });
    const rowOf = (name: RegExp) => screen.getAllByRole('rowheader').find((h) => name.test(h.textContent ?? ''))!.closest('tr')!;
    expect(table).toBeTruthy();
    expect(rowOf(/Faster code review/).textContent).toContain('Reported');
    expect(rowOf(/Support contractor/).textContent).toContain('Booked');
    const editors = screen.getAllByText(/^Edit:/);
    const first = editors[0]!.closest('details')!;
    fireEvent.change(first.querySelector('select[id$="-dest"]')!, { target: { value: 'spend-removed' } });
    const inputs = first.querySelectorAll('input');
    const byLabel = (t: RegExp) => [...first.querySelectorAll('label')].find((l) => t.test(l.textContent ?? ''))!;
    fireEvent.change(document.getElementById(byLabel(/Attested by/).htmlFor)!, { target: { value: 'CFO' } });
    fireEvent.change(document.getElementById(byLabel(/Attested on/).htmlFor)!, { target: { value: '2026-12-15' } });
    expect(inputs.length).toBeGreaterThan(0);
    expect(rowOf(/Faster code review/).textContent).toContain('Booked');
  });
});
