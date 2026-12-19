import { invoiceTotalsByStatus, reconcileInvoices, type FocusReport, type InvoiceDetailReport, type ReconcileStatus } from '@ficecal/focus';
import { ChecksSection } from './FocusChecks';
import { OfficialRules } from './OfficialRules';
import { money } from '../lib/format';

const day = (iso: string) => (iso ? iso.slice(0, 10) : '–');
const amounts = (o: Record<string, number>) => Object.entries(o).map(([c, v]) => money(v, c, 2)).join(' + ') || '–';
const signed = (v: number, c: string) => `${v >= 0.005 ? '+' : v <= -0.005 ? '−' : ''}${money(Math.abs(v), c, 2)}`;

const STATUS: Record<ReconcileStatus, { label: string; tone: string }> = {
  match: { label: 'Matches', tone: 's-good' },
  differs: { label: 'Differs', tone: 's-bad' },
  'not-in-usage': { label: 'Not in usage data', tone: 's-warn' },
  'not-in-invoices': { label: 'No invoice', tone: 's-warn' },
  voided: { label: 'Voided', tone: 's-none' },
};
const ISSUE: Record<string, string> = {
  Issued: 'Issued: a valid bill to pay',
  Open: 'Open: provisional, may still change',
  Voided: 'Voided: cancelled, nothing to pay',
};

/** FOCUS Invoice Detail dataset: the invoices, and whether they agree with the Cost and Usage data. */
export function InvoicesReport({ name, report, usage }: { name: string; report: InvoiceDetailReport; usage?: { name: string; report: FocusReport } }) {
  const errors = report.issues.filter((i) => i.severity === 'error');
  const byStatus = invoiceTotalsByStatus(report.invoices);
  const rec = usage ? reconcileInvoices(report.invoices, usage.report.billedByInvoice) : null;
  const differs = rec?.rows.filter((r) => r.status === 'differs' || r.status === 'not-in-usage' || r.status === 'not-in-invoices') ?? [];
  const pending = rec ? Object.entries(rec.notYetInvoiced).filter(([, v]) => Math.abs(v) >= 0.005) : [];

  return (
    <>
      <section className={`panel answer ${report.conforms ? 'verdict-saves' : 'verdict-costs-more'}`} aria-labelledby="inv-answer">
        <h2 id="inv-answer">Invoices</h2>
        <p className="verdict">
          {report.conforms
            ? `Looks like a valid FOCUS ${report.focusVersion} Invoice Detail file`
            : `${report.header.missing.Mandatory.length + errors.length} problem${report.header.missing.Mandatory.length + errors.length === 1 ? '' : 's'} to fix in the Invoice Detail file`}
        </p>
        <p className="headline">
          {name}: <strong>{report.invoices.length}</strong> invoice{report.invoices.length === 1 ? '' : 's'} with {report.rowCount} line{report.rowCount === 1 ? '' : 's'}.{' '}
          {rec &&
            (!rec.usageHasInvoiceIds
              ? <>{usage!.name} has no InvoiceId, so the two files cannot be matched.</>
              : differs.length === 0
                ? <>Every invoice agrees with {usage!.name}.</>
                : <><strong>{differs.length}</strong> invoice{differs.length === 1 ? ' does' : 's do'} not agree with {usage!.name}.</>)}
        </p>
        <dl className="kpis">
          {(['Issued', 'Open', 'Voided'] as const).filter((s) => byStatus[s]).map((s) => (
            <div key={s}><dt>{ISSUE[s]}</dt><dd>{amounts(byStatus[s]!)}</dd></div>
          ))}
        </dl>
        {!usage && <p className="hint">Add the matching Cost and Usage file to check each invoice against your usage data.</p>}
      </section>

      <section className="panel" aria-labelledby="inv-list">
        <h2 id="inv-list">The invoices</h2>
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr><th scope="col">Invoice</th><th scope="col">Status</th><th scope="col">Billing period</th><th scope="col">Issued</th><th scope="col">Due</th><th scope="col">Total</th></tr>
            </thead>
            <tbody>
              {report.invoices.map((i) => (
                <tr key={i.issuer + i.invoiceId}>
                  <th scope="row">
                    {i.invoiceId} <span className="range">{i.issuer}</span>
                    {i.adjusts && <span className="hint or-note">Adjusts invoice {i.adjusts}.</span>}
                  </th>
                  <td>{i.status}</td>
                  <td className="nowrap">{day(i.billingPeriodStart)} to {day(i.billingPeriodEnd)}</td>
                  <td className="nowrap">{day(i.issueDate)}</td>
                  <td className="nowrap">{day(i.dueDate)} <span className="range">{i.paymentTerms}</span></td>
                  <td>{amounts(i.totals)}{Object.keys(i.paymentTotals).length > 0 && <span className="range"> paid as {amounts(i.paymentTotals)}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {rec && rec.usageHasInvoiceIds && (
        <section className="panel" aria-labelledby="inv-rec">
          <h2 id="inv-rec">Does each invoice agree with your usage data?</h2>
          <p>
            FiceCal adds up BilledCost for each invoice in both files (matched on invoice issuer and InvoiceId, per billing currency) and compares the totals.
            A difference means a charge is on one side but not the other: ask your provider before you pay.
          </p>
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr><th scope="col">Invoice</th><th scope="col">Result</th><th scope="col">On the invoice</th><th scope="col">In usage data</th><th scope="col">Difference</th></tr>
              </thead>
              <tbody>
                {rec.rows.map((r) => (
                  <tr key={r.issuer + r.invoiceId + r.currency}>
                    <th scope="row">{r.invoiceId} <span className="range">{r.invoiceStatus ?? ''}</span></th>
                    <td><span className={`status ${STATUS[r.status].tone}`}>{STATUS[r.status].label}</span></td>
                    <td>{r.invoiced === null ? '–' : money(r.invoiced, r.currency, 2)}</td>
                    <td>{r.usage === null ? '–' : money(r.usage, r.currency, 2)}</td>
                    <td className={r.status === 'differs' ? 'warn' : undefined}>{r.difference === null ? '–' : signed(r.difference, r.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pending.length > 0 && (
            <p className="hint">
              Not invoiced yet: {pending.map(([c, v]) => signed(v, c)).join(', ')} of usage data has no InvoiceId (for example a credit or a charge in a
              billing period that is still open). It should appear on a later invoice.
            </p>
          )}
        </section>
      )}

      <ChecksSection id="inv-check" title={`Invoice Detail checks (FOCUS ${report.focusVersion})`} datasetName="Invoice Detail" header={report.header} issues={report.issues} />
      <OfficialRules id="inv-official" title={`Official FOCUS ${report.conformance.modelVersion} rules for Invoice Detail`} report={report.conformance} />
    </>
  );
}
