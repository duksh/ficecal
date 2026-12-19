// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FocusExplorer } from '../src/screens/FocusExplorer';

afterEach(cleanup);

const SAMPLE = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-sample.csv'), 'utf8');
const CC_SAMPLE = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-contract-commitment-sample.csv'), 'utf8');
const csvFile = (text: string, name = 'bill.csv') => new File([text], name, { type: 'text/csv' });

describe('<FocusExplorer />', () => {
  it('explains that the file stays in the browser', () => {
    render(<FocusExplorer />);
    expect(screen.getByText(/never uploaded/i)).toBeTruthy();
    expect(screen.getByLabelText('Choose CSV or Parquet files')).toBeTruthy();
  });

  it('analyses the synthetic sample: conformant, savings ladder, AI tokens', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), csvFile(SAMPLE, 'focus-1.5-sample.csv'));
    expect(await screen.findByText(/Looks like valid FOCUS 1.5/)).toBeTruthy();
    expect(screen.getByRole('figure', { name: /four FOCUS costs/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '4. AI tokens' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'solora-reasoning-pro' })).toBeTruthy();
    expect(screen.getByText(/All rows passed the value checks/)).toBeTruthy();
  });

  it('lists what to fix in a broken file', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), csvFile('BilledCost,ProviderName\n$5,Aura\n'));
    expect(await screen.findByText(/problems to fix/)).toBeTruthy();
    expect(screen.getByText(/missing: /)).toBeTruthy();
    expect(screen.getByText(/removed in FOCUS 1.4/)).toBeTruthy();
    expect(screen.getByText('1: $5')).toBeTruthy();
  });

  it('refuses other file types with a clear message', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), new File(['x'], 'bill.xlsx'), { applyAccept: false });
    expect((await screen.findByRole('alert')).textContent).toMatch(/\.csv or \.parquet/);
  });

  it('explains when a .parquet file is not valid Parquet', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), new File(['PAR1 broken'], 'bill.parquet'), { applyAccept: false });
    expect((await screen.findByRole('alert')).textContent).toMatch(/valid Parquet/);
  });

  it('reads a Contract Commitment file on its own and asks for the usage file', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), csvFile(CC_SAMPLE, 'contracts.csv'));
    expect(await screen.findByText(/valid FOCUS 1.5 Contract Commitment file/)).toBeTruthy();
    expect(screen.getByText(/Add the matching Cost and Usage file/)).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: /Prepaid Solora token pack/ })).toBeTruthy();
  });

  it('links both datasets and shows fulfilment against pace', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), [csvFile(SAMPLE, 'usage.csv'), csvFile(CC_SAMPLE, 'contracts.csv')]);
    expect(await screen.findByRole('heading', { name: 'How far each commitment is fulfilled' })).toBeTruthy();
    expect(screen.getByText('On track')).toBeTruthy();
    expect(screen.getByText('Behind pace')).toBeTruthy();
    expect(screen.getByText('Not started')).toBeTruthy();
    expect(screen.getByText(/is behind pace by 2025-12-01/)).toBeTruthy();
    expect(screen.getByRole('img', { name: /50% fulfilled, 66% of the period passed/ })).toBeTruthy();
    await userEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]!);
    expect(screen.getByText(/Add the matching Cost and Usage file/)).toBeTruthy();
  });

  it('recognises a SKU Price file and says it is not analysed yet', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), csvFile('SkuPriceId,UnitPrice,PricingUnit\np1,0.1,Hours\n', 'prices.csv'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/SKU Price file/);
  });
});
