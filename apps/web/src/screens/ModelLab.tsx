import { useMemo, useState } from 'react';
import { monteCarlo, tornado, verifyScenario, type ScenarioEnvelope } from '@ficecal/engine';
import register from '@ficecal/data/assumptions.json';
import { EvidenceChip } from '../components/EvidenceChip';
import { Tornado } from '../components/Tornado';
import { Histogram } from '../components/Histogram';
import { investmentStudy, useCaseStudy, type InvestmentStudyInputs, type Study } from '../lib/lab';
import type { UseCaseInputs } from '../lib/useCase';
import { money, pct } from '../lib/format';

type AnyStudy = Study<UseCaseInputs> | Study<InvestmentStudyInputs>;
type StudyId = AnyStudy['id'];

export function ModelLab() {
  const [useCase, setUseCase] = useState<UseCaseInputs | undefined>();
  const [investment, setInvestment] = useState<InvestmentStudyInputs | undefined>();
  const [which, setWhich] = useState<StudyId>('investment-b');
  const [seed, setSeed] = useState(20261219);
  const [loaded, setLoaded] = useState<{ ok: boolean; text: string } | null>(null);

  const study: AnyStudy = which === 'use-case' ? useCaseStudy(useCase) : investmentStudy(which === 'investment-a' ? 'a' : 'b', investment);
  const fmt = (v: number) => (!Number.isFinite(v) ? 'n/a' : study.format === 'percent' ? pct(v) : money(v, study.currency));
  const fmtInput = (id: string, v: number) => {
    const p = study.params.find((x) => x.id === id);
    if (!p) return String(v);
    return p.unit === 'share' ? pct(v) : v.toLocaleString('en-GB', { maximumFractionDigits: 2 });
  };

  const t = useMemo(() => tornado(study.inputs as never, study.params as never, study.metric as never), [study.id, useCase, investment]);
  const mc = useMemo(() => monteCarlo(study.inputs as never, study.params as never, study.metric as never, { runs: 2000, seed, threshold: study.threshold }),
    [study.id, useCase, investment, seed]);

  async function load(file: File) {
    try {
      const s = JSON.parse(await readText(file)) as ScenarioEnvelope<Record<string, unknown>>;
      const ok = await verifyScenario(s);
      const { screen, realisation, ...rest } = s.inputs ?? {};
      if (screen === 'ai-use-case-check') {
        setUseCase(rest as unknown as UseCaseInputs);
        setWhich('use-case');
      } else if (screen === 'investment-case') {
        setInvestment({ inputs: rest as never, realisation: typeof realisation === 'number' ? realisation : 1 });
        setWhich('investment-b');
      } else throw new Error('This file is not a FiceCal scenario this version can open.');
      setLoaded({
        ok,
        text: ok
          ? `“${s.title}” loaded. Fingerprint verified (${s.hash!.slice(0, 12)}…): the inputs are exactly as saved on ${s.createdAt.slice(0, 10)} with engine ${s.engineVersion}.`
          : `“${s.title}” loaded, but the fingerprint does NOT match: the file was changed after it was saved. Treat these results as unverified.`,
      });
    } catch (e) {
      setLoaded({ ok: false, text: e instanceof Error ? e.message : 'The file could not be read.' });
    }
  }

  return (
    <section aria-labelledby="lab-title" className="screen">
      <header className="screen-head">
        <h1 id="lab-title">Model Lab</h1>
        <p>
          For researchers and expert reviewers. See which assumptions drive each result, how confident the result is when those assumptions are
          uncertain, and reproduce any saved scenario exactly.
        </p>
      </header>

      <div className="panel">
        <h2>1. Choose a result to examine</h2>
        <div className="field">
          <label htmlFor="lab-study">Result</label>
          <select id="lab-study" value={which} onChange={(e) => setWhich(e.target.value as StudyId)}>
            <option value="investment-b">Investment Case: WA-ROI of option B (augment and redeploy)</option>
            <option value="investment-a">Investment Case: WA-ROI of option A (automate and exit)</option>
            <option value="use-case">AI Use-Case Check: monthly saving</option>
          </select>
          <p className="hint">
            Uses {(which === 'use-case' ? useCase : investment) ? 'the scenario file you loaded' : 'the example inputs (proposal Table 2, or the support-ticket example)'}.
            Load your own scenario file in section 5.
          </p>
        </div>
        {loaded && <p className={loaded.ok ? 'ok-note' : 'error'} role="status">{loaded.text}</p>}
      </div>

      <section className="panel" aria-labelledby="lab-sens">
        <h2 id="lab-sens">2. Which assumptions matter most?</h2>
        <Tornado base={t.base} bars={t.bars} fmt={fmt} fmtInput={fmtInput}
          caption={`${study.metricLabel}: change when each input moves across its range, one at a time`} />
        <p className="note">
          Read it from the top: the longest bars are the assumptions to measure first. This is one-at-a-time sensitivity; section 3 varies them all together.
        </p>
      </section>

      <section className="panel" aria-labelledby="lab-mc">
        <h2 id="lab-mc">3. How sure can we be?</h2>
        <dl className="kpis">
          <div><dt>Pessimistic (P10)</dt><dd>{fmt(mc.p10)}</dd></div>
          <div><dt>Middle (P50)</dt><dd>{fmt(mc.p50)}</dd></div>
          <div><dt>Optimistic (P90)</dt><dd>{fmt(mc.p90)}</dd></div>
          <div><dt>Chance it {study.thresholdLabel}</dt><dd>{probText(mc.probAbove)}</dd></div>
        </dl>
        {mc.p50 < t.base && (
          <p className="note">
            The middle result ({fmt(mc.p50)}) is below the base case ({fmt(t.base)}) because several ranges lean to the downside: costs overrun more
            often than they underrun, and savings rarely exceed the plan.
          </p>
        )}
        <Histogram samples={mc.samples} threshold={study.threshold} fmt={fmt}
          caption={`${study.metricLabel} across ${mc.runs.toLocaleString('en-GB')} simulated futures`}
          marks={[{ label: 'P10', value: mc.p10 }, { label: 'P50', value: mc.p50 }, { label: 'P90', value: mc.p90 }]} />
        <details className="why">
          <summary>How this is calculated</summary>
          <p>
            Monte Carlo simulation: in each of {mc.runs.toLocaleString('en-GB')} runs, every input in the register below is drawn from a triangular
            distribution (low, base, high) and the result is recalculated. P10 means 10% of runs came out lower. Think of it as asking
            “what if” {mc.runs.toLocaleString('en-GB')} times with slightly different, plausible assumptions.
          </p>
          <div className="field">
            <label htmlFor="lab-seed">Random seed (the same seed always gives the same numbers)</label>
            <input id="lab-seed" type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 0)} />
          </div>
          <p className="note">Inputs are varied independently. Real assumptions may move together (for example, low success rate and high rework), which widens the range.</p>
        </details>
      </section>

      <section className="panel" aria-labelledby="lab-reg">
        <h2 id="lab-reg">4. Assumption register</h2>
        <div className="table-scroll">
          <table className="data">
            <caption>Inputs varied for this result</caption>
            <thead><tr><th scope="col">Assumption</th><th scope="col">Base</th><th scope="col">Low to high</th><th scope="col">Evidence</th><th scope="col">Why this range</th></tr></thead>
            <tbody>
              {study.params.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{p.label}</th>
                  <td>{fmtInput(p.id, p.base)}{p.unit !== 'share' && <span className="range"> {p.unit}</span>}</td>
                  <td>{fmtInput(p.id, p.low)} to {fmtInput(p.id, p.high)}</td>
                  <td><EvidenceChip level={p.evidence} /></td>
                  <td>{p.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="data">
            <caption>Shared defaults (packages/data/assumptions.json, updated {register.updated})</caption>
            <thead><tr><th scope="col">Id</th><th scope="col">Value</th><th scope="col">Evidence</th><th scope="col">Source or note</th></tr></thead>
            <tbody>
              {register.assumptions.map((a) => (
                <tr key={a.id}>
                  <th scope="row"><code>{a.id}</code></th>
                  <td>{a.value === null ? 'you enter it' : `${a.value} ${a.unit}`}</td>
                  <td><EvidenceChip level={a.evidence as never} /></td>
                  <td>{'source' in a && a.source ? `${a.source} ` : ''}{a.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" aria-labelledby="lab-load">
        <h2 id="lab-load">5. Reproduce a saved scenario</h2>
        <p>
          Every screen can save a scenario file with a SHA-256 fingerprint. Load one here to check it has not been changed and to examine it above.
          The file stays in your browser.
        </p>
        <p className="dz-actions">
          <input id="lab-file" className="visually-hidden" type="file" accept=".json,application/json"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} />
          <label className="button-like" htmlFor="lab-file">Load scenario file</label>
          {(useCase || investment) && (
            <button type="button" className="secondary" onClick={() => { setUseCase(undefined); setInvestment(undefined); setLoaded(null); }}>Back to the examples</button>
          )}
        </p>
      </section>
    </section>
  );
}

/** Never show a rounded 0% or 100% when the true share is only close to it. */
const probText = (p: number) => (p > 0.995 && p < 1 ? 'over 99%' : p > 0 && p < 0.005 ? 'under 1%' : pct(p));

function readText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsText(file);
  });
}
