import { fulfilment, unmatchedApplied, type ContractCommitmentReport, type FocusReport, type Fulfilment, type FulfilmentStatus } from '@ficecal/focus';
import { ChecksSection } from './FocusChecks';
import { money, pct } from '../lib/format';

const STATUS: Record<FulfilmentStatus, { label: string; tone: 'good' | 'warn' | 'bad' | 'muted' }> = {
  fulfilled: { label: 'Fulfilled', tone: 'good' },
  'on-track': { label: 'On track', tone: 'good' },
  behind: { label: 'Behind pace', tone: 'warn' },
  'ended-short': { label: 'Ended short', tone: 'bad' },
  'not-started': { label: 'Not started', tone: 'muted' },
  'no-data': { label: 'No usage linked', tone: 'muted' },
  'not-measurable': { label: 'Cannot measure', tone: 'muted' },
};

const SCALE: Record<string, string> = { '1000': 'thousand', '1000000': 'million', '1000000000': 'billion' };
/** Money for currency units; otherwise a quantity, reading FOCUS block units like "1000000 Tokens" as "million tokens". */
const amount = (x: number | null, unit: string) => {
  if (x === null) return 'n/a';
  if (/^[A-Z]{3}$/.test(unit)) return money(x, unit);
  const block = unit.match(/^(\d+) (.+)$/);
  const label = block && SCALE[block[1]!] ? `${SCALE[block[1]!]} ${block[2]!.toLowerCase()}` : unit;
  return `${x.toLocaleString('en-GB', { maximumFractionDigits: x < 100 ? 1 : 0 })} ${label}`;
};
const day = (iso: string) => (iso ? iso.slice(0, 10) : '?');

/** FOCUS Contract Commitment dataset, with fulfilment when a Cost and Usage file is loaded too. */
export function ContractsReport({ name, report, usage }: { name: string; report: ContractCommitmentReport; usage?: FocusReport }) {
  const errors = report.issues.filter((i) => i.severity === 'error');
  const contracts = new Set(report.commitments.map((c) => c.contractId)).size;
  const rows = usage ? fulfilment(report.commitments, usage.contractApplied, usage.lastChargePeriodEnd) : null;
  const unmatched = usage ? unmatchedApplied(report.commitments, usage.contractApplied) : [];
  const behind = rows?.filter((r) => r.status === 'behind' || r.status === 'ended-short') ?? [];

  return (
    <>
      <section className={`panel answer ${report.conforms ? 'verdict-saves' : 'verdict-costs-more'}`} aria-labelledby="cc-answer">
        <h2 id="cc-answer">Contract commitments</h2>
        <p className="verdict">
          {report.conforms
            ? `Looks like a valid FOCUS ${report.focusVersion} Contract Commitment file`
            : `${report.header.missing.Mandatory.length + errors.length} problem${report.header.missing.Mandatory.length + errors.length === 1 ? '' : 's'} to fix in the Contract Commitment file`}
        </p>
        <p className="headline">
          {name}: <strong>{report.commitments.length}</strong> commitment{report.commitments.length === 1 ? '' : 's'} in <strong>{contracts}</strong> contract
          {contracts === 1 ? '' : 's'}.{' '}
          {rows
            ? behind.length
              ? <><strong>{behind.length}</strong> {behind.length === 1 ? 'is' : 'are'} behind pace by {day(usage!.lastChargePeriodEnd ?? '')}.</>
              : <>None is behind pace by {day(usage!.lastChargePeriodEnd ?? '')}.</>
            : 'Add the matching Cost and Usage file to see how far each commitment is fulfilled.'}
        </p>
        <dl className="kpis">
          {Object.entries(report.costByStatus).flatMap(([cur, byStatus]) =>
            Object.entries(byStatus).map(([status, v]) => (
              <div key={cur + status}>
                <dt>{status} commitments</dt>
                <dd>{money(v, cur)}</dd>
              </div>
            )),
          )}
        </dl>
      </section>

      {rows && (
        <section className="panel" aria-labelledby="cc-fulfil">
          <h2 id="cc-fulfil">How far each commitment is fulfilled</h2>
          <p className="hint">
            Measured from the ContractApplied column of the Cost and Usage file, up to {day(usage!.lastChargePeriodEnd ?? '')}. The bar is the share
            fulfilled; the line is the share of the commitment period that has passed. A bar left of the line is behind pace.
          </p>
          <ul className="fulfil-list">
            {rows.map((r) => (
              <FulfilmentRow key={r.commitment.id} f={r} />
            ))}
          </ul>
          {unmatched.length > 0 && (
            <p className="warn" role="status">
              The Cost and Usage file applies charges to {unmatched.length === 1 ? 'a commitment' : 'commitments'} not listed in this file: {unmatched.join(', ')}.
            </p>
          )}
          <details className="why">
            <summary>How is fulfilment worked out?</summary>
            <ul>
              <li><strong>Spend</strong> commitments are measured in money: the sum of ContractCommitmentAppliedCost, against ContractCommitmentCost, in the billing currency.</li>
              <li><strong>Usage</strong> commitments are measured in quantity: the sum of ContractCommitmentAppliedQuantity in the same unit, against ContractCommitmentQuantity.</li>
              <li><strong>Pace</strong> compares the share fulfilled with the share of the period that has passed. More than 5 points under is “behind pace”. The projection assumes the same rate until the end.</li>
              <li>Think of a phone plan with 10 GB a month: half-way through the month you would expect to have used about 5 GB. Using 2 GB means you are paying for data you may never use.</li>
            </ul>
            <p className="note">Rule from the FOCUS 1.5 Contract Commitments appendix (“Commitment Categorization”). The data date is the last ChargePeriodEnd, not today, so the result can be reproduced from the files.</p>
          </details>
        </section>
      )}

      <section className="panel" aria-labelledby="cc-list">
        <h2 id="cc-list">Commitments</h2>
        <div className="table-scroll">
          <table className="data">
            <caption className="visually-hidden">All contract commitments</caption>
            <thead>
              <tr>
                <th scope="col">Commitment</th>
                <th scope="col">Kind</th>
                <th scope="col">Provider</th>
                <th scope="col">Period</th>
                <th scope="col">Status</th>
                <th scope="col">Committed</th>
              </tr>
            </thead>
            <tbody>
              {report.commitments.map((c) => (
                <tr key={c.id}>
                  <th scope="row">
                    {c.description || c.id} <span className="range">{c.id}</span>
                  </th>
                  <td>
                    {c.category} · {c.model}
                    <span className="range"> {c.type}</span>
                  </td>
                  <td>{c.serviceProvider}{c.invoiceIssuer && c.invoiceIssuer !== c.serviceProvider && <span className="range"> via {c.invoiceIssuer}</span>}</td>
                  <td>{day(c.periodStart)} to {day(c.periodEnd)}</td>
                  <td>{c.lifecycleStatus}</td>
                  <td>
                    {c.cost !== null ? money(c.cost, c.billingCurrency) : '—'}
                    {c.quantity !== null && c.unit && c.unit !== c.billingCurrency && <span className="range"> {amount(c.quantity, c.unit)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ChecksSection id="cc-check" title={`Contract Commitment checks (FOCUS ${report.focusVersion})`} datasetName="Contract Commitment" header={report.header} issues={report.issues} />
    </>
  );
}

function FulfilmentRow({ f }: { f: Fulfilment }) {
  const s = STATUS[f.status];
  const c = f.commitment;
  const filled = Math.min(1, f.fulfilled ?? 0);
  return (
    <li className={`fulfil tone-${s.tone}`}>
      <div className="fulfil-head">
        <span className="fulfil-name">{c.description || c.id}</span>
        <span className={`chip tone-${s.tone}`}>{s.label}</span>
      </div>
      <div
        className="fulfil-bar"
        role="img"
        aria-label={`${f.fulfilled === null ? 'Unknown share' : pct(f.fulfilled)} fulfilled, ${f.elapsed === null ? 'unknown share' : pct(f.elapsed)} of the period passed`}
      >
        <span className="fill" style={{ width: `${filled * 100}%` }} />
        {f.elapsed !== null && <span className="marker" style={{ left: `${f.elapsed * 100}%` }} />}
      </div>
      <p className="fulfil-text">
        {amount(f.applied, f.unit)} of {amount(f.target, f.unit)}
        {f.fulfilled !== null && <> ({pct(f.fulfilled)})</>}
        {f.elapsed !== null && <>, {pct(f.elapsed)} of the period passed</>}
        {f.projected !== null && f.target !== null && f.status !== 'fulfilled' && (
          <>. At this rate: <strong>{amount(f.projected, f.unit)}</strong> by {day(c.periodEnd)}
            {f.projected < f.target && <>, a shortfall of <strong>{amount(f.target - f.projected, f.unit)}</strong></>}</>
        )}
        .
      </p>
      {f.note && <p className="hint">{f.note}</p>}
    </li>
  );
}
