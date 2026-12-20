// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EvidenceImport } from '../src/screens/EvidenceImport';
import { SAMPLE_FILES, detectVestTable, readVestCsv } from '../src/lib/vest';

afterEach(cleanup);

describe('VEST CSV reader', () => {
  it('tells the five tables apart by their columns', () => {
    expect(SAMPLE_FILES.map((f) => readVestCsv(f.text).table)).toEqual(['cost', 'telemetry', 'tasks', 'outcomes', 'values']);
    expect(detectVestTable(['BilledCost'])).toBeNull();
  });

  it('reads the model from a FOCUS SkuPriceDetails JSON column', () => {
    const csv = 'ServiceProviderName,BillingAccountId,ServiceName,ChargePeriodStart,ChargePeriodEnd,ChargeCategory,BillingCurrency,EffectiveCost,SkuPriceDetails\n' +
      'P,A,API,2026-01-01,2026-02-01,Usage,USD,5,"{""ModelId"":""m-1"",""TokenDirection"":""Input""}"\n';
    const t = readVestCsv(csv);
    expect(t.table).toBe('cost');
    expect((t.rows[0] as { ModelId: string }).ModelId).toBe('m-1');
  });

  it('names the line and column that are wrong', () => {
    const bad = SAMPLE_FILES[3]!.text.replace('Settled,deflected_ticket,true,600', 'Done,deflected_ticket,true,600');
    expect(() => readVestCsv(bad)).toThrow('Line 2: OutcomeStatus must be Pending or Settled.');
    expect(() => readVestCsv('ValueClaimId\nx\n')).toThrow(/Value is missing WorkloadId/);
  });
});

describe('<EvidenceImport />', () => {
  it('opens on the sample and follows cost to booked value', () => {
    render(<EvidenceImport />);
    expect(screen.getByText('USD 1,500', { selector: 'strong' })).toBeTruthy();
    expect(screen.getByText(/the other/).textContent).toMatch(/USD 300/);
    const kpis = screen.getByText('Cost per qualified outcome', { selector: 'dt' }).closest('div')!;
    expect(within(kpis).getByText('USD 2.18')).toBeTruthy();
    expect(within(screen.getByText('Scrap rate', { selector: 'dt' }).closest('div')!).getByText('17%')).toBeTruthy();
    const claims = screen.getByRole('table', { name: 'Value claims' });
    const cro = within(claims).getByText('vc_cro_upsell').closest('tr')!;
    expect(within(cro).getByText('Reported')).toBeTruthy();
    expect(within(cro).getByText(/Booked needs AttestorId/)).toBeTruthy();
    const cfo = within(claims).getByText('vc_cfo_opex').closest('tr')!;
    expect(within(cfo).getByText('Booked')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save evidence file' })).toBeTruthy();
  });

  it('replaces the sample with your own files and reports a bad file', async () => {
    const u = userEvent.setup();
    render(<EvidenceImport />);
    const input = document.getElementById('ev-file') as HTMLInputElement;
    await u.upload(input, [
      new File([SAMPLE_FILES[0]!.text], 'my-cost.csv', { type: 'text/csv' }),
      new File(['hello\n1\n'], 'notes.csv', { type: 'text/csv' }),
    ]);
    expect(await screen.findByText(/notes\.csv: This is not a VEST table/)).toBeTruthy();
    expect(screen.getByText('my-cost.csv')).toBeTruthy();
    expect(screen.getAllByText('USD 1,500', { selector: 'strong' })[0]!.closest('p')!.textContent).toMatch(/No telemetry covers the other USD 1,500/);
    expect(screen.getByRole('button', { name: 'Show the sample again' })).toBeTruthy();
  });
});
