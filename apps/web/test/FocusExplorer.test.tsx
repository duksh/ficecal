// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FocusExplorer } from '../src/screens/FocusExplorer';

afterEach(cleanup);

const SAMPLE = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-sample.csv'), 'utf8');
const CC_SAMPLE = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-contract-commitment-sample.csv'), 'utf8');
const SP_SAMPLE = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-sku-price-sample.csv'), 'utf8');
const INV_SAMPLE = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-invoice-detail-sample.csv'), 'utf8');
const BP_SAMPLE = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-billing-period-sample.csv'), 'utf8');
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

  it('runs the official FOCUS rules and lets the reader say which features their billing has', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), csvFile(SAMPLE, 'focus-1.5-sample.csv'));
    expect(await screen.findByRole('heading', { name: '6. Official FOCUS 1.5 rules' })).toBeTruthy();
    expect(screen.getByText('Every rule FiceCal could run holds.')).toBeTruthy();
    // Regions are ticked because the file has RegionId; split cost allocation is not.
    expect((screen.getByRole('checkbox', { name: /^Regions/ }) as HTMLInputElement).checked).toBe(true);
    const split = screen.getByRole('checkbox', { name: /^Split cost allocation/ }) as HTMLInputElement;
    expect(split.checked).toBe(false);
    await userEvent.click(split);
    expect(screen.getByText(/MUST rules broken\./)).toBeTruthy();
    expect(screen.getByText(/CostAndUsage MUST include AllocatedMethodId/)).toBeTruthy();
  });

  it('flags the official model’s wrong interval names on the Contract Commitment sample', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), csvFile(CC_SAMPLE, 'cc.csv'));
    expect(await screen.findByRole('heading', { name: 'Official FOCUS 1.5 rules for Contract Commitment' })).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: /^Contract commitments/ }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('1 MUST rule broken.')).toBeTruthy();
    expect(screen.getByText(/known model error, not a problem in your file \(reported as FOCUS_Spec issue #2927/)).toBeTruthy();
  });

  it('lists what to fix in a broken file', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), csvFile('BilledCost,ProviderName\n$5,Aura\n'));
    expect(await screen.findByText(/problems to fix/)).toBeTruthy();
    expect(screen.getByText(/missing: /)).toBeTruthy();
    expect(screen.getByText(/removed in FOCUS 1.4/)).toBeTruthy();
    // Found by FiceCal's own checks and by the official rules (type and number format).
    expect(screen.getAllByText('1: $5').length).toBeGreaterThanOrEqual(2);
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

  it('reads a SKU Price file on its own: negotiated rates and price changes as of a chosen date', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), csvFile(SP_SAMPLE, 'prices.csv'));
    expect(await screen.findByText(/valid FOCUS 1.5 SKU Price file/)).toBeTruthy();
    expect(screen.getByText(/27/, { selector: 'strong' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Prices as of'), { target: { value: '2025-12-01' } });
    expect(screen.getByRole('heading', { name: 'Your negotiated rates on 2025-12-01' })).toBeTruthy();
    expect(screen.getAllByText('Upcoming')).toHaveLength(2);
    expect(screen.queryByRole('heading', { name: 'Were you charged the listed price?' })).toBeNull();
  });

  it('checks the charged prices against the price list when usage is loaded too', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), [csvFile(SAMPLE, 'usage.csv'), csvFile(SP_SAMPLE, 'prices.csv')]);
    expect(await screen.findByRole('heading', { name: 'Were you charged the listed price?' })).toBeTruthy();
    const headline = (re: RegExp) => (_: string, el: Element | null) => !!el?.classList.contains('headline') && re.test(el.textContent ?? '');
    expect(screen.getByText(headline(/2 charged prices differ from the price list, a difference of \+USD 16\.56/))).toBeTruthy();
    expect(screen.getByText(/Not in the price list: k8s-mgmt-std/)).toBeTruthy();
    expect((screen.getByLabelText('Prices as of') as HTMLInputElement).value).toBe('2025-12-01');
  });

  it('reads an Invoice Detail file on its own and asks for the usage file', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), csvFile(INV_SAMPLE, 'invoices.csv'));
    expect(await screen.findByRole('heading', { name: 'Invoices' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: /INV-AW-2025-10/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Does each invoice agree with your usage data?' })).toBeNull();
    expect(screen.getByRole('heading', { name: /Official FOCUS 1\.5 rules for Invoice Detail/ })).toBeTruthy();
  });

  it('reconciles invoices with usage and shows which billing periods are final', async () => {
    render(<FocusExplorer />);
    await userEvent.upload(screen.getByLabelText('Choose CSV or Parquet files'), [
      csvFile(SAMPLE, 'usage.csv'), csvFile(INV_SAMPLE, 'invoices.csv'), csvFile(BP_SAMPLE, 'periods.csv'),
    ]);
    expect(await screen.findByRole('heading', { name: 'Does each invoice agree with your usage data?' })).toBeTruthy();
    expect(screen.getByText(/Not invoiced yet/)).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Billing periods' })).toBeTruthy();
    const headline = (re: RegExp) => (_: string, el: Element | null) => !!el?.classList.contains('headline') && re.test(el.textContent ?? '');
    expect(screen.getByText(headline(/% of the .* billed in usage\.csv is final/))).toBeTruthy();
    expect(screen.getByText('Invoice Detail:', { exact: false })).toBeTruthy();
    expect(screen.getByText('Billing Period:', { exact: false })).toBeTruthy();
  });
});
