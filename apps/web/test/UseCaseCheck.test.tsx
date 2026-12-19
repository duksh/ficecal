// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UseCaseCheck } from '../src/screens/UseCaseCheck';

afterEach(cleanup);

describe('<UseCaseCheck />', () => {
  it('shows an answer first, with the example inputs', () => {
    render(<UseCaseCheck />);
    expect(screen.getByRole('heading', { name: 'Answer' })).toBeTruthy();
    expect(screen.getByText('Likely to save money')).toBeTruthy();
    expect(screen.getByRole('figure', { name: /cost ladder/i })).toBeTruthy();
  });

  it('every input has an accessible label', () => {
    render(<UseCaseCheck />);
    for (const name of ['Tasks per month', 'Human cost per task', 'AI success rate', 'One-off setup cost']) {
      expect(screen.getByLabelText(new RegExp(name))).toBeTruthy();
    }
  });

  it('updates the verdict when the human baseline becomes cheap', async () => {
    render(<UseCaseCheck />);
    const human = screen.getByLabelText(/Human cost per task/);
    await userEvent.clear(human);
    await userEvent.type(human, '2');
    expect(screen.getByText('Likely to cost more than doing it by hand')).toBeTruthy();
  });

  it('shows a readable error instead of crashing on bad input', async () => {
    render(<UseCaseCheck />);
    const rate = screen.getByLabelText(/AI success rate/);
    await userEvent.clear(rate);
    expect(screen.getByRole('alert').textContent).toMatch(/success rate/);
  });

  it('carbon stays empty until energy is entered, then the reference point fills it', async () => {
    render(<UseCaseCheck />);
    expect(screen.getByText(/Enter the energy per task/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Use reference point: 6 × 0.24 Wh/ }));
    const energy = screen.getByLabelText(/Energy per task/) as HTMLInputElement;
    expect(energy.value).toBe('1.44');
    expect(screen.getByRole('figure', { name: /lowest-carbon regions and yours/ })).toBeTruthy();
    expect(screen.getByText(/would cut this by/)).toBeTruthy();
  });

  it('fills prices from the dated catalogue and shows the source date', async () => {
    render(<UseCaseCheck />);
    await userEvent.selectOptions(screen.getByLabelText(/Fill prices from the catalogue/), 'Anthropic|Claude Sonnet 5.5');
    expect((screen.getByLabelText(/^Output and reasoning/) as HTMLInputElement).value).toBe('10');
    expect(screen.getByText(/checked on 2026-12-19/)).toBeTruthy();
    await userEvent.clear(screen.getByLabelText(/^Input(?! tokens)/));
    expect((screen.getByLabelText(/Fill prices from the catalogue/) as HTMLSelectElement).value).toBe('');
  });

  it('shows the Big-T class and warns about T(∞) when sub-agents have no hard stop', async () => {
    render(<UseCaseCheck />);
    expect(screen.getByRole('heading', { name: /How will the AI bill grow/ })).toBeTruthy();
    const ladder = screen.getByRole('list', { name: /Big-T ladder/ });
    expect(ladder.querySelector('[aria-current="true"]')?.textContent).toMatch(/T\(n·k\)/);
    const depth = screen.getByLabelText(/Agent depth/);
    await userEvent.clear(depth);
    await userEvent.type(depth, '2');
    await userEvent.click(screen.getByLabelText(/There is a hard stop/));
    const after = screen.getByRole('list', { name: /Big-T ladder/ });
    expect(after.querySelector('[aria-current="true"]')?.textContent).toMatch(/T\(∞\)/);
    expect(screen.getByText(/One stuck task can loop without limit/)).toBeTruthy();
  });
});
