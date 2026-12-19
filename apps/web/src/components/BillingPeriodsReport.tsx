import { finalShare, periodCoverage, type BillingPeriodReport, type FocusReport, type InvoiceDetailReport } from '@ficecal/focus';
import { ChecksSection } from './FocusChecks';
import { OfficialRules } from './OfficialRules';
import { money, pct } from '../lib/format';

const day = (iso: string) => (iso ? iso.slice(0, 10) : '–');
const FINALITY = {
  final: { label: 'Final', tone: 's-good' },
  preliminary: { label: 'May still change', tone: 's-warn' },
  unknown: { label: 'Unknown', tone: 's-none' },
} as const;

/** FOCUS Billing Period dataset: which months are final, with the usage and invoices in each. */
export function BillingPeriodsReport({ name, report, usage, invoices }: {
  name: string;
  report: BillingPeriodReport;
  usage?: { name: string; report: FocusReport };
  invoices?: { name: string; report: InvoiceDetailReport };
}) {
  const errors = report.issues.filter((i) => i.severity === 'error');
  const cov = periodCoverage(report.periods, usage?.report.billedByPeriod, invoices?.report.invoices);
  const share = Object.entries(finalShare(cov));
  const open = report.periods.filter((p) => p.status === 'Open').length;
  const warnings = cov.filter((c) => c.warnings.length > 0).length;

  return (
    <>
      <section className={`panel answer ${report.conforms ? 'verdict-saves' : 'verdict-costs-more'}`} aria-labelledby="bp-answer">
        <h2 id="bp-answer">Billing periods</h2>
        <p className="verdict">
          {report.conforms
            ? `Looks like a valid FOCUS ${report.focusVersion} Billing Period file`
            : `${report.header.missing.Mandatory.length + errors.length} problem${report.header.missing.Mandatory.length + errors.length === 1 ? '' : 's'} to fix in the Billing Period file`}
        </p>
        <p className="headline">
          {name}: <strong>{report.periods.length}</strong> billing period{report.periods.length === 1 ? '' : 's'}, <strong>{open}</strong> still open.{' '}
          {share.map(([c, s]) => (
            <span key={c}>{s.total !== 0 && <><strong>{pct(s.final / s.total)}</strong> of the {money(s.total, c)} billed in {usage!.name} is final. </>}</span>
          ))}
          {warnings > 0 && <strong>{warnings} period{warnings === 1 ? ' needs' : 's need'} a look.</strong>}
        </p>
        <p className="hint">
          A <strong>closed</strong> period is final: every invoice is issued and the data will not change, so it is safe for month-end reports and chargeback.
          An <strong>open</strong> period may still change.
          {!usage && ' Add the Cost and Usage file to see how much of your spend is final.'}
        </p>
      </section>

      <section className="panel" aria-labelledby="bp-list">
        <h2 id="bp-list">Period by period</h2>
        <div className="table-scroll">
          <div className="table-scroll">
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Billing period</th><th scope="col">Status</th>
                {usage && <th scope="col">Billed (usage data)</th>}
                {invoices && <th scope="col">Invoices</th>}
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {cov.map((c) => {
                const p = report.periods.find((x) => x.issuer === c.issuer && x.start === c.periodStart);
                return (
                  <tr key={c.issuer + c.periodStart}>
                    <th scope="row" className="nowrap">{day(c.periodStart)}{p && <> to {day(p.end)}</>} <span className="range">{c.issuer}</span></th>
                    <td><span className={`status ${FINALITY[c.finality].tone}`}>{c.status ?? 'Not listed'}</span> <span className="range">{FINALITY[c.finality].label}</span></td>
                    {usage && <td>{Object.entries(c.billed).map(([cur, v]) => money(v, cur, 2)).join(', ') || '–'}</td>}
                    {invoices && <td>{Object.entries(c.invoices).map(([s, n]) => `${n} ${s}`).join(', ') || '–'}</td>}
                    <td>{c.warnings.join(' ') || (p ? <span className="range">Updated {day(p.lastUpdated)}</span> : '')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      </section>

      <ChecksSection id="bp-check" title={`Billing Period checks (FOCUS ${report.focusVersion})`} datasetName="Billing Period" header={report.header} issues={report.issues} />
      <OfficialRules id="bp-official" title={`Official FOCUS ${report.conformance.modelVersion} rules for Billing Period`} report={report.conformance} />
    </>
  );
}
