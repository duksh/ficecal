import { useMemo, useState } from 'react';
import { sealScenario, ENGINE_VERSION, SCENARIO_SCHEMA_VERSION } from '@ficecal/engine';
import { NumberField } from '../components/NumberField';
import { EvidenceChip } from '../components/EvidenceChip';
import { RoiChart } from '../components/RoiChart';
import { ValueClaims } from '../components/ValueClaims';
import { TABLE2_INPUTS, evaluateInvestment, roiCurve, InvestmentInputError, type InvestmentInputs, type InvestmentResult, type OptionInputs, type OptionResult } from '../lib/investment';
import { pct } from '../lib/format';

// Categorical slots 1–3 of the validated default palette (dataviz skill), in fixed order.
const COLORS = { naive: '#257de0', a: '#f47230', b: '#00b894' };

export function InvestmentCase() {
  const [inputs, setInputs] = useState<InvestmentInputs>(TABLE2_INPUTS);
  const [realisation, setRealisation] = useState(1);
  const set = <K extends keyof InvestmentInputs>(k: K, v: InvestmentInputs[K]) => setInputs((p) => ({ ...p, [k]: v }));
  const setOpt = (which: 'a' | 'b', k: keyof OptionInputs, v: number) => setInputs((p) => ({ ...p, [which]: { ...p[which], [k]: v } }));

  const outcome = useMemo((): { result?: InvestmentResult; error?: string } => {
    try {
      return { result: evaluateInvestment(inputs, realisation) };
    } catch (e) {
      return { error: e instanceof InvestmentInputError ? e.message : 'Something in the inputs could not be calculated.' };
    }
  }, [inputs, realisation]);

  const unit = `${inputs.currency} ${inputs.unitLabel}`.trim();

  return (
    <section aria-labelledby="ic-title" className="screen">
      <header className="screen-head">
        <h1 id="ic-title">Investment Case</h1>
        <p>
          What is the real return on an AI programme once people are counted? Compare the usual FinOps view (platform cost against labour saved)
          with the <strong>Workforce-Adjusted ROI</strong>, which adds severance, reskilling, rework and the value of people working with AI.
          The example is Table 2 of the AAPGF research proposal.
        </p>
      </header>

      <div className="ucc-grid">
        <form className="panel inputs" aria-label="Investment inputs" onSubmit={(e) => e.preventDefault()}>
          <h2>1. The programme</h2>
          <p className="note">All amounts in <strong>{unit}</strong>, over the whole period.</p>
          <NumberField label="Years" value={inputs.years} onChange={(v) => set('years', v)} min={1} step={1} evidence="user" />
          <NumberField label="Yearly cost of one employee" unit={unit} value={inputs.salaryPerFte} onChange={(v) => set('salaryPerFte', v)} min={0} evidence="user"
            hint="Salary plus benefits and overheads (fully loaded)." />
          <NumberField label="Platform build cost" unit={unit} value={inputs.platformBuild} onChange={(v) => set('platformBuild', v)} min={0} evidence="user" />
          <NumberField label="Platform running cost per year" unit={unit} value={inputs.platformRunPerYear} onChange={(v) => set('platformRunPerYear', v)} min={0} evidence="user"
            hint="Cloud, model tokens, licences and support. The AI Use-Case Check and FOCUS Explorer help estimate this." />

          {(['a', 'b'] as const).map((k) => (
            <OptionFields key={k} o={inputs[k]} unit={unit} onChange={(f, v) => setOpt(k, f, v)} open={k === 'b'} />
          ))}
          <p>
            <button type="button" className="secondary" onClick={() => { setInputs(TABLE2_INPUTS); setRealisation(1); }}>Reset to the proposal's Table 2</button>
          </p>
        </form>

        <div className="results" aria-live="polite">
          {outcome.error && <div className="panel error" role="alert">{outcome.error}</div>}
          {outcome.result && <Results inputs={inputs} r={outcome.result} unit={unit} realisation={realisation} setRealisation={setRealisation} setClaims={(c) => set('valueClaims', c)} />}
        </div>
      </div>
    </section>
  );
}

function OptionFields({ o, unit, onChange, open }: { o: OptionInputs; unit: string; onChange: (k: keyof OptionInputs, v: number) => void; open: boolean }) {
  const f = (k: keyof OptionInputs, label: string, opts: { unit?: string; hint?: string; evidence?: 'user' | 'assumed' | 'practitioner' } = {}) => (
    <NumberField label={label} unit={opts.unit} hint={opts.hint} evidence={opts.evidence ?? 'user'} min={0}
      value={o[k] as number} onChange={(v) => onChange(k, v)} />
  );
  return (
    <details className="expert" open={open}>
      <summary>Option {o.name}</summary>
      <h3>People</h3>
      {f('automatedFte', 'Roles automated (FTE)', { hint: 'Work the AI takes over, in full-time equivalents. Its salary cost is the automation saving.' })}
      {f('exitFte', 'People who leave (FTE)')}
      {f('severanceMultiple', 'Severance, in years of salary', { hint: 'For example 1 = one year of salary per person who leaves.' })}
      {f('reskillFte', 'People reskilled for a new role (FTE)')}
      {f('reskillCostPerHead', 'Reskilling cost per person', { unit })}
      {f('upskillFte', 'People upskilled to work with AI (FTE)')}
      {f('upskillCostPerHead', 'Upskilling cost per person', { unit })}
      {f('avoidedHireFte', 'Hires avoided by redeploying staff (FTE)', { hint: 'Redeployed people fill roles you would otherwise recruit for.' })}
      <h3>Quality and value</h3>
      {f('rework', 'Rework and AI error cost', { unit, evidence: 'assumed', hint: 'Fixing AI mistakes, incidents and checks, over the whole period. Table 2 values are implied, not stated in the proposal.' })}
      {f('augmentationUplift', 'Value of people working with AI', { unit, evidence: 'assumed', hint: 'Extra output from augmented staff, over the whole period. Table 2 value is implied.' })}
    </details>
  );
}

function Results({ inputs, r, unit, realisation, setRealisation, setClaims }: {
  inputs: InvestmentInputs; r: InvestmentResult; unit: string; realisation: number; setRealisation: (v: number) => void;
  setClaims: (c: NonNullable<InvestmentInputs['valueClaims']>) => void;
}) {
  const m = (x: number) => `${x.toLocaleString('en-GB', { maximumFractionDigits: 2 })}`;
  const be = (o: OptionResult) =>
    o.breakEven === null ? 'does not rely on automation savings' : o.breakEven === 0 ? 'pays back even if none arrive' : o.breakEven > 1 ? 'never, even at 100%' : `needs ${pct(o.breakEven)} to arrive`;
  const best = r.a.at.roi >= r.b.at.roi ? r.a : r.b;
  const other = best === r.a ? r.b : r.a;
  const rows: [string, (o: OptionResult) => number | string][] = [
    ['Platform (build + running)', (o) => m(o.at.breakdown.platform)],
    ['Severance, reskilling, upskilling', (o) => m(o.at.breakdown.transition)],
    ['Rework and AI errors', (o) => m(o.at.breakdown.rework)],
    ['Total cost', (o) => m(o.at.totalCost)],
    [`Automation savings × ${pct(realisation)}`, (o) => m(o.benefits.automationLabourSavings * realisation)],
    ['Hires avoided', (o) => m(o.benefits.avoidedExternalHiring ?? 0)],
    ['Value of people working with AI', (o) => m(o.benefits.augmentationUplift ?? 0)],
    ['Total benefit', (o) => m(o.at.totalBenefit)],
    ['Net value', (o) => m(o.at.netValue)],
    ['ROI', (o) => pct(o.at.roi)],
    ['ROI if only 50% of savings arrive', (o) => pct(o.atHalf.roi)],
    ['Break-even', (o) => be(o)],
  ];
  const opts = [r.naive, r.a, r.b];

  return (
    <>
      <section className={`panel answer ${best.at.roi > 0 ? 'verdict-saves' : 'verdict-costs-more'}`} aria-labelledby="ic-answer">
        <h2 id="ic-answer">Answer</h2>
        <p className="verdict">{best.at.roi > 0 ? `${best.name} gives the better return` : 'Neither option pays back on these assumptions'}</p>
        <p className="headline">
          Counting people costs, <strong>{best.name}</strong> returns <strong>{pct(best.at.roi)}</strong> against {pct(other.at.roi)} for {other.name}.
          The naive FinOps view would have promised <strong>{pct(r.naive.at.roi)}</strong>.
        </p>
        <dl className="kpis">
          {opts.map((o) => (
            <div key={o.name}><dt>{o.name}: break-even</dt><dd>{be(o)}</dd></div>
          ))}
        </dl>
      </section>

      <section className="panel" aria-labelledby="ic-risk">
        <h2 id="ic-risk">2. What if the savings don't all arrive?</h2>
        <div className="field">
          <label htmlFor="ic-real">Share of planned automation savings that arrive: {pct(realisation)}</label>
          <input id="ic-real" type="range" min={0} max={100} step={5} value={Math.round(realisation * 100)}
            onChange={(e) => setRealisation(Number(e.target.value) / 100)} aria-describedby="ic-real-hint" />
          <p className="hint" id="ic-real-hint">
            The Benefit Realisation Factor (proposal Table 1). AI projects often deliver less than planned; only the automation savings depend on it.
          </p>
        </div>
        <RoiChart
          marker={realisation}
          series={[
            { name: r.naive.name, short: 'Naive', color: COLORS.naive, dashed: true, points: roiCurve(r.naive) },
            { name: r.a.name, short: 'A', color: COLORS.a, points: roiCurve(r.a) },
            { name: r.b.name, short: 'B', color: COLORS.b, points: roiCurve(r.b) },
          ]}
        />
      </section>

      <section className="panel" aria-labelledby="ic-table">
        <h2 id="ic-table">3. Side by side ({unit})</h2>
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th scope="col"></th>{opts.map((o) => <th key={o.name} scope="col">{o.name}</th>)}</tr></thead>
            <tbody>
              {rows.map(([label, f]) => (
                <tr key={label} className={/^(Total|Net|ROI$)/.test(label) ? 'strong' : undefined}>
                  <th scope="row">{label}</th>{opts.map((o) => <td key={o.name}>{f(o)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details className="why">
          <summary>Why? How these numbers are calculated</summary>
          <ul>
            <li><strong>Total cost</strong> = platform build + running cost × years + severance + reskilling + upskilling + rework.</li>
            <li><strong>Total benefit</strong> = roles automated × salary × years × share that arrives + hires avoided × salary × years + value of people working with AI.</li>
            <li><strong>ROI</strong> = (benefit − cost) ÷ cost. <strong>Break-even</strong> = the share of automation savings at which ROI is 0.</li>
            <li>The <strong>naive FinOps view</strong> counts only the platform and Option A's automation savings, as many business cases do.</li>
          </ul>
          <p>
            <EvidenceChip level="assumed" /> The proposal's Table 2 only adds up with rework of 19 (A) and 6 (B) and an augmentation value of 37.5 (B),
            which the proposal text does not state. They are used here so the table can be reproduced; replace them with your own estimates.
            Full method: <a href="https://github.com/duksh/ficecal/blob/develop/docs/model-spec.md#5-workforce-transition-cost-and-value--wtcvwaroits">model specification §5</a>.
          </p>
        </details>
      </section>

      <ValueClaims claims={inputs.valueClaims ?? []} currency={inputs.currency} onChange={setClaims} />

      <section className="panel aapgf" aria-labelledby="ic-aapgf">
        <h2 id="ic-aapgf">Framework coverage (AAPGF)</h2>
        <p>
          This screen covers the cross-cutting <strong>Workforce Transition Cost and Value</strong> dimension and feeds <strong>Layer 5</strong>{' '}
          (executive accountability: a return the board can defend). Platform running cost comes from <strong>Layer 3</strong> (AI FinOps).
        </p>
        <SaveScenario inputs={inputs} realisation={realisation} />
      </section>
    </>
  );
}

function SaveScenario({ inputs, realisation }: { inputs: InvestmentInputs; realisation: number }) {
  const [status, setStatus] = useState('');
  async function save() {
    const sealed = await sealScenario({
      schemaVersion: SCENARIO_SCHEMA_VERSION,
      engineVersion: ENGINE_VERSION,
      title: 'Investment Case: Workforce-Adjusted ROI',
      createdAt: new Date().toISOString(),
      currency: inputs.currency,
      inputs: { screen: 'investment-case', realisation, ...inputs },
    });
    const blob = new Blob([JSON.stringify(sealed, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ficecal-investment-${sealed.hash!.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setStatus(`Saved. Fingerprint ${sealed.hash!.slice(0, 12)}…`);
  }
  return (
    <p>
      <button type="button" onClick={save}>Save scenario file</button> <span role="status">{status}</span>
    </p>
  );
}
