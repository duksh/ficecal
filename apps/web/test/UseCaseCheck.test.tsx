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
});
