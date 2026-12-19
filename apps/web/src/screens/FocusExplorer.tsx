import { useRef, useState } from 'react';
import { topN, FOCUS_VERSION, type BillingPeriodReport, type ContractCommitmentReport, type FocusReport, type InvoiceDetailReport, type SkuPriceReport } from '@ficecal/focus';
import { analyseFile } from '../lib/focusFile';
import { ContractsReport } from '../components/ContractsReport';
import { PricesReport } from '../components/PricesReport';
import { InvoicesReport } from '../components/InvoicesReport';
import { BillingPeriodsReport } from '../components/BillingPeriodsReport';
import { ChecksSection } from '../components/FocusChecks';
import { OfficialRules } from '../components/OfficialRules';
import { CostLadder } from '../components/CostLadder';
import { BarList } from '../components/BarList';
import { money, pct } from '../lib/format';

const SAMPLES = [
  'focus-1.5-sample.csv',
  'focus-1.5-contract-commitment-sample.csv',
  'focus-1.5-sku-price-sample.csv',
  'focus-1.5-invoice-detail-sample.csv',
  'focus-1.5-billing-period-sample.csv',
];

type Status = { kind: 'idle' } | { kind: 'working'; name: string; ratio: number } | { kind: 'error'; message: string };
interface Loaded {
  usage?: { name: string; report: FocusReport };
  contracts?: { name: string; report: ContractCommitmentReport };
  prices?: { name: string; report: SkuPriceReport };
  invoices?: { name: string; report: InvoiceDetailReport };
  periods?: { name: string; report: BillingPeriodReport };
}

export function FocusExplorer() {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [loaded, setLoaded] = useState<Loaded>({});
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  /** Read each file in turn; each FOCUS dataset fills its own slot. */
  async function run(files: File[]) {
    for (const file of files) {
      setStatus({ kind: 'working', name: file.name, ratio: 0 });
      try {
        const report = await analyseFile(file, (ratio) => setStatus({ kind: 'working', name: file.name, ratio }));
        if (report.dataset === 'cost-and-usage') setLoaded((l) => ({ ...l, usage: { name: file.name, report } }));
        else if (report.dataset === 'contract-commitment') setLoaded((l) => ({ ...l, contracts: { name: file.name, report } }));
        else if (report.dataset === 'invoice-detail') setLoaded((l) => ({ ...l, invoices: { name: file.name, report } }));
        else if (report.dataset === 'billing-period') setLoaded((l) => ({ ...l, periods: { name: file.name, report } }));
        else setLoaded((l) => ({ ...l, prices: { name: file.name, report } }));
        setStatus({ kind: 'idle' });
      } catch (e) {
        setStatus({ kind: 'error', message: e instanceof Error ? e.message : 'The file could not be read.' });
        return;
      }
    }
  }

  async function trySample() {
    try {
      const files = await Promise.all(
        SAMPLES.map(async (n) => {
          const res = await fetch(`${import.meta.env.BASE_URL}samples/${n}`);
          if (!res.ok) throw new Error(`Could not load the sample file (HTTP ${res.status}).`);
          return new File([await res.blob()], n, { type: 'text/csv' });
        }),
      );
      await run(files);
    } catch (e) {
      setStatus({ kind: 'error', message: e instanceof Error ? e.message : 'Could not load the sample file.' });
    }
  }

  return (
    <section aria-labelledby="fx-title" className="screen">
      <header className="screen-head">
        <h1 id="fx-title">FOCUS Explorer</h1>
        <p>
          Check a cloud or AI bill exported in the FOCUS {FOCUS_VERSION} format, and see what you really pay, what you save, and what
          your AI tokens cost. <strong>The file is read inside your browser and is never uploaded.</strong>
        </p>
      </header>

      <div
        className={`panel dropzone${dragging ? ' dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const fs = [...e.dataTransfer.files];
          if (fs.length) void run(fs);
        }}
      >
        <h2>1. Choose a FOCUS file</h2>
        <p>
          Drag a CSV or Parquet file here, or several at once. FiceCal reads all five FOCUS datasets: <strong>Cost and Usage</strong>, <strong>Contract
          Commitment</strong>, <strong>SKU Price</strong>, <strong>Invoice Detail</strong> and <strong>Billing Period</strong>. Load them together
          to see how far each commitment is fulfilled, whether you were charged the prices on your price list, whether each invoice matches the
          usage behind it, and which costs are final.
        </p>
        <p className="dz-actions">
          <input id="fx-file" ref={input} className="visually-hidden" type="file" accept=".csv,text/csv,.parquet" multiple
            onChange={(e) => {
              const fs = [...(e.target.files ?? [])];
              if (fs.length) void run(fs);
              e.target.value = '';
            }} />
          <label className="button-like" htmlFor="fx-file">Choose CSV or Parquet files</label>
          <button type="button" className="secondary" onClick={trySample}>Try the sample files</button>
        </p>
        <details className="why">
          <summary>Where do I get a FOCUS file?</summary>
          <ul>
            <li><strong>Google Cloud:</strong> set up the FOCUS export to BigQuery, query the FOCUS view for one billing month, and save the result as CSV or export it to Parquet.</li>
            <li><strong>AWS:</strong> create a FOCUS data export in Billing and Cost Management (Data Exports), then download a CSV or Parquet part.</li>
            <li><strong>Azure:</strong> in Cost Management, create a FOCUS cost export and download the CSV.</li>
          </ul>
          <p className="note">
            For contracts, price lists, invoices and billing periods, export the matching FOCUS datasets where your provider offers them.
            The sample files are <strong>synthetic</strong>: they use the made-up provider names from the FOCUS specification (Aura Web, Solora AI) and invented prices.
          </p>
        </details>
      </div>

      <div aria-live="polite">
        {status.kind === 'working' && (
          <div className="panel" role="status">
            Reading {status.name}… {status.ratio > 0 && `${Math.round(status.ratio * 100)}%`}
            <progress max={1} value={status.ratio || undefined} aria-label="Reading file" />
          </div>
        )}
        {status.kind === 'error' && (
          <div className="panel error" role="alert">
            {status.message}
          </div>
        )}
        {(loaded.usage || loaded.contracts || loaded.prices || loaded.invoices || loaded.periods) && (
          <div className="panel loaded-files">
            <h2 className="visually-hidden">Loaded files</h2>
            <ul>
              {loaded.usage && (
                <li>
                  <strong>Cost and Usage:</strong> {loaded.usage.name}{' '}
                  <button type="button" className="link" onClick={() => setLoaded((l) => ({ ...l, usage: undefined }))}>Remove</button>
                </li>
              )}
              {loaded.contracts && (
                <li>
                  <strong>Contract Commitment:</strong> {loaded.contracts.name}{' '}
                  <button type="button" className="link" onClick={() => setLoaded((l) => ({ ...l, contracts: undefined }))}>Remove</button>
                </li>
              )}
              {loaded.prices && (
                <li>
                  <strong>SKU Price:</strong> {loaded.prices.name}{' '}
                  <button type="button" className="link" onClick={() => setLoaded((l) => ({ ...l, prices: undefined }))}>Remove</button>
                </li>
              )}
              {loaded.invoices && (
                <li>
                  <strong>Invoice Detail:</strong> {loaded.invoices.name}{' '}
                  <button type="button" className="link" onClick={() => setLoaded((l) => ({ ...l, invoices: undefined }))}>Remove</button>
                </li>
              )}
              {loaded.periods && (
                <li>
                  <strong>Billing Period:</strong> {loaded.periods.name}{' '}
                  <button type="button" className="link" onClick={() => setLoaded((l) => ({ ...l, periods: undefined }))}>Remove</button>
                </li>
              )}
            </ul>
          </div>
        )}
        {loaded.usage && <Report name={loaded.usage.name} report={loaded.usage.report} />}
        {loaded.contracts && <ContractsReport name={loaded.contracts.name} report={loaded.contracts.report} usage={loaded.usage?.report} />}
        {loaded.prices && <PricesReport name={loaded.prices.name} report={loaded.prices.report} usage={loaded.usage} />}
        {loaded.invoices && <InvoicesReport name={loaded.invoices.name} report={loaded.invoices.report} usage={loaded.usage} />}
        {loaded.periods && (
          <BillingPeriodsReport name={loaded.periods.name} report={loaded.periods.report} usage={loaded.usage} invoices={loaded.invoices} />
        )}
      </div>
    </section>
  );
}

function Report({ name, report }: { name: string; report: FocusReport }) {
  const [cur, setCur] = useState(0);
  const c = report.currencies[cur];
  const h = report.header;
  const mandatoryTotal = h.present.Mandatory.length + h.missing.Mandatory.length;
  const errors = report.issues.filter((i) => i.severity === 'error');

  if (!c) return <div className="panel error" role="alert">The file has a header but no rows.</div>;
  const cc = c.currency;
  const m = (x: number) => money(x, cc);
  const months = Object.keys(c.byMonth).sort();
  const aiSpend = c.byServiceCategory['AI and Machine Learning'] ?? 0;
  const used = c.commitment.usedEffectiveCost;
  const unused = c.commitment.unusedEffectiveCost;
  const s = c.savings;

  return (
    <>
      <section className={`panel answer ${report.conforms ? 'verdict-saves' : 'verdict-costs-more'}`} aria-labelledby="fx-answer">
        <h2 id="fx-answer">Answer</h2>
        <p className="verdict">
          {report.conforms
            ? `Looks like valid FOCUS ${report.focusVersion} on the checks FiceCal runs`
            : `${h.missing.Mandatory.length + errors.length} problem${h.missing.Mandatory.length + errors.length === 1 ? '' : 's'} to fix before you rely on this file`}
        </p>
        <p className="headline">
          {name}: <strong>{report.rowCount.toLocaleString('en-GB')}</strong> rows, billing month{months.length === 1 ? '' : 's'} {months.join(', ')}.
          You used <strong>{m(c.totals.EffectiveCost)}</strong> of services (effective cost) and were invoiced <strong>{m(c.totals.BilledCost)}</strong>.
        </p>
        {report.currencies.length > 1 && (
          <div className="field">
            <label htmlFor="fx-cur">Billing currency</label>
            <select id="fx-cur" value={cur} onChange={(e) => setCur(Number(e.target.value))}>
              {report.currencies.map((x, i) => (
                <option key={x.currency} value={i}>{x.currency} ({x.rows} rows)</option>
              ))}
            </select>
            <p className="hint">This file has several billing currencies. FiceCal never adds them together.</p>
          </div>
        )}
        <dl className="kpis">
          <div><dt>Mandatory columns</dt><dd>{h.present.Mandatory.length} of {mandatoryTotal}</dd></div>
          <div><dt>Effective savings rate</dt><dd>{s.totalRate === null ? 'n/a' : pct(s.totalRate)}</dd></div>
          <div><dt>AI and ML share of spend</dt><dd>{c.totals.EffectiveCost > 0 ? pct(aiSpend / c.totals.EffectiveCost) : 'n/a'}</dd></div>
          {used + unused > 0 && <div><dt>Commitment used</dt><dd>{pct(used / (used + unused))}</dd></div>}
          {report.tokens && <div><dt>Cost per 1M tokens</dt><dd>{report.tokens.costPerMillionTokens === null ? 'n/a' : m(report.tokens.costPerMillionTokens)}</dd></div>}
        </dl>
      </section>

      <section className="panel" aria-labelledby="fx-costs">
        <h2 id="fx-costs">2. From price list to what you pay</h2>
        <CostLadder
          caption={`The four FOCUS costs for usage (${cc})`}
          currency={cc}
          steps={[
            { label: 'List cost', value: c.comparison.ListCost, note: 'the public price tag' },
            { label: 'Contracted cost', value: c.comparison.ContractedCost, note: `after your negotiated discount: saves ${m(s.negotiated)}` },
            { label: 'Effective cost', value: c.comparison.EffectiveCost, note: `after commitments, net of unused commitment: saves ${m(s.commitment)} more` },
          ]}
        />
        <p>
          In total you paid <strong>{m(s.total)}</strong> less than list price on usage, an effective savings rate of{' '}
          <strong>{s.totalRate === null ? 'n/a' : pct(s.totalRate)}</strong>.
        </p>
        <details className="why">
          <summary>What do the four costs mean?</summary>
          <p>Think of buying fuel:</p>
          <ul>
            <li><strong>List cost</strong> is the price on the pump.</li>
            <li><strong>Contracted cost</strong> is the price with your company fuel card (a negotiated discount).</li>
            <li><strong>Effective cost</strong> also spreads prepaid deals over the days you used them, like a monthly fuel pass, including the part of the pass you paid for but did not use. It is the best number for unit costs and showback.</li>
            <li><strong>Billed cost</strong> is what the invoice says this month, for example the whole fuel pass on the day you bought it. Use it to reconcile invoices and plan cash.</li>
          </ul>
          <p className="note">
            Method: FOCUS {report.focusVersion} Cost Comparison, on Usage rows only (purchases are already spread into the effective cost of the usage they cover).
            {c.correctionRows > 0 && ` ${c.correctionRows} correction row${c.correctionRows === 1 ? '' : 's'} left out.`}{' '}
            The effective savings rate is (list − effective) ÷ list.
          </p>
        </details>
      </section>

      <section className="panel" aria-labelledby="fx-where">
        <h2 id="fx-where">3. Where the money goes</h2>
        <div className="two-col">
          <BarList title="Effective cost by service category" currency={cc} items={topN(c.byServiceCategory, 8)} />
          <BarList title="Top services" currency={cc} items={topN(c.byService, 8)} />
        </div>
        <table className="data">
          <caption>Charge categories</caption>
          <thead><tr><th scope="col">Category</th><th scope="col">Effective cost</th><th scope="col">Billed cost</th></tr></thead>
          <tbody>
            {Object.entries(c.byChargeCategory).map(([k, v]) => (
              <tr key={k}><th scope="row">{k}</th><td>{m(v.EffectiveCost)}</td><td>{m(v.BilledCost)}</td></tr>
            ))}
          </tbody>
        </table>
        {months.length > 1 && (
          <table className="data">
            <caption>By billing month</caption>
            <thead><tr><th scope="col">Month</th><th scope="col">Effective cost</th><th scope="col">Billed cost</th></tr></thead>
            <tbody>
              {months.map((k) => (
                <tr key={k}><th scope="row">{k}</th><td>{m(c.byMonth[k]!.EffectiveCost)}</td><td>{m(c.byMonth[k]!.BilledCost)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        {used + unused > 0 && (
          <p>
            <strong>Commitments:</strong> {m(used)} of commitment covered real usage and {m(unused)} went unused
            ({pct(unused / (used + unused))} waste). {unused / (used + unused) > 0.05
              ? 'Consider a smaller commitment or moving more steady workloads onto it.'
              : 'Utilisation is healthy.'}
          </p>
        )}
      </section>

      {report.tokens && (
        <section className="panel" aria-labelledby="fx-ai">
          <h2 id="fx-ai">4. AI tokens</h2>
          <dl className="kpis">
            <div><dt>Tokens</dt><dd>{(report.tokens.tokens / 1e6).toLocaleString('en-GB', { maximumFractionDigits: 1 })} million</dd></div>
            <div><dt>Token spend</dt><dd>{m(report.tokens.effectiveCost)}</dd></div>
            <div><dt>Cost per 1M tokens</dt><dd>{report.tokens.costPerMillionTokens === null ? 'n/a' : m(report.tokens.costPerMillionTokens)}</dd></div>
            <div><dt>Prompt-cache hit rate</dt><dd>{report.tokens.cacheHitRate === null ? 'n/a' : pct(report.tokens.cacheHitRate)}</dd></div>
            <div><dt>Cache cost efficiency</dt><dd>{report.tokens.cacheCostEfficiency === null ? 'n/a' : pct(report.tokens.cacheCostEfficiency)}</dd></div>
          </dl>
          <table className="data">
            <caption>By model</caption>
            <thead><tr><th scope="col">Model</th><th scope="col">Token spend</th><th scope="col">Input ÷ output tokens</th></tr></thead>
            <tbody>
              {Object.entries(report.tokens.costByModel).sort((a, b) => b[1] - a[1]).map(([id, v]) => {
                const ratio = report.tokens!.inputOutputRatioByModel[id];
                return (
                  <tr key={id}><th scope="row">{id}</th><td>{m(v)}</td><td>{ratio == null ? 'n/a' : `${ratio.toFixed(1)} : 1`}</td></tr>
                );
              })}
            </tbody>
          </table>
          <p className="note">
            Token rows are Usage rows in the “AI and Machine Learning” service category whose consumed unit is tokens; model and token type come from
            SkuPriceDetails (ModelId, TokenDirection, TokenCacheAction). Cache hit rate = cached input tokens read ÷ all input tokens. Cache cost efficiency = 1 − what the input tokens cost ÷ what they would have cost at each model's own uncached input price (0% = break-even, below 0% = cache writes cost more than reads save; Tokenomics Foundation Prompt Cache Explainer, provisional). It needs Uncached input rows to know each model's normal price.
            Use these figures in the <a href="#/use-case">AI Use-Case Check</a> instead of guesses.
          </p>
        </section>
      )}

      <ChecksSection id="fx-check" title={`5. FOCUS ${report.focusVersion} checks`} datasetName="Cost and Usage" header={h} issues={report.issues} />
      <OfficialRules id="fx-official" title={`6. Official FOCUS ${report.conformance.modelVersion} rules`} report={report.conformance} />
    </>
  );
}

