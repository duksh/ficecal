import { useEffect, useMemo, useState } from 'react';
import { EvidenceChip } from '../components/EvidenceChip';
import { NumberField } from '../components/NumberField';
import { readText } from '../lib/readText';
import {
  CONTROLS, DEFAULT_POLICY, STATUS_TEXT, auditChain, buildPack, exampleScenarios, readScenario,
  type AuditEntry, type BoardPack as Pack, type BoardPolicy, type LoadedScenario,
} from '../lib/board';

/** Layer 5: the one-page board pack, built only from sealed scenario files. */
export function BoardPack() {
  const [scenarios, setScenarios] = useState<LoadedScenario[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [policy, setPolicy] = useState<BoardPolicy>(DEFAULT_POLICY);
  const [audit, setAudit] = useState<{ of: LoadedScenario[]; entries: AuditEntry[]; head: string } | null>(null);

  useEffect(() => {
    void exampleScenarios().then(setScenarios);
  }, []);
  useEffect(() => {
    let live = true;
    void auditChain(scenarios).then((a) => live && setAudit({ ...a, of: scenarios }));
    return () => {
      live = false;
    };
  }, [scenarios]);

  const built = useMemo<{ pack?: Pack; error?: string }>(() => {
    try {
      return { pack: buildPack(scenarios, policy) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'The scenarios could not be combined.' };
    }
  }, [scenarios, policy]);

  async function load(files: File[]) {
    const ok: LoadedScenario[] = [];
    const bad: string[] = [];
    for (const f of files) {
      try {
        ok.push(await readScenario(f.name, await readText(f)));
      } catch (e) {
        bad.push(`${f.name}: ${e instanceof Error ? e.message : 'could not be read'}`);
      }
    }
    setErrors(bad);
    if (ok.length) {
      setScenarios((prev) => {
        // Your own files replace the examples. An identical file is listed once; a changed copy is kept so it shows as changed.
        const mine = prev.filter((s) => !s.example);
        const key = (s: LoadedScenario) => JSON.stringify(s.envelope);
        const seen = new Set(mine.map(key));
        return [...mine, ...ok.filter((s) => !seen.has(key(s)) && Boolean(seen.add(key(s))))];
      });
    }
  }

  const setControl = (id: keyof BoardPolicy['controls'], v: boolean) => setPolicy((p) => ({ ...p, controls: { ...p.controls, [id]: v } }));
  const usingExamples = scenarios.some((s) => s.example);

  return (
    <section aria-labelledby="bp-title" className="screen">
      <header className="screen-head no-print">
        <h1 id="bp-title">Board pack</h1>
        <p>
          One page for the board: is AI delivering value we can book, and are its risks controlled? It is built only from scenario files you saved in
          the AI Use-Case Check, the Investment Case and the Evidence screen, so every figure can be traced and reproduced.
        </p>
      </header>

      <div className="two-col no-print">
        <section className="panel" aria-labelledby="bp-load">
          <h2 id="bp-load">1. Scenario and evidence files</h2>
          <p className="hint">
            {usingExamples
              ? 'Showing the worked examples. Add your own saved files to replace them.'
              : `${scenarios.length} file${scenarios.length === 1 ? '' : 's'} loaded. The newest verified file of each kind feeds the page; older ones stay in the audit log.`}
          </p>
          <p>
            <input id="bp-files" className="visually-hidden" type="file" accept=".json,application/json" multiple
              onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void load(fs); }} />
            <label className="button-like" htmlFor="bp-files">Add scenario files</label>{' '}
            {!usingExamples && <button type="button" className="secondary" onClick={() => { setErrors([]); void exampleScenarios().then(setScenarios); }}>Back to the examples</button>}
          </p>
          {errors.length > 0 && <div className="error" role="alert"><ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
          {scenarios.some((s) => !s.verified) && (
            <p className="warn" role="status">A file's fingerprint does not match: it was changed after saving. It is listed in the audit log but not used for any figure.</p>
          )}
        </section>

        <section className="panel" aria-labelledby="bp-policy">
          <h2 id="bp-policy">2. Board policy</h2>
          <NumberField label="Longest payback the board accepts" unit="months" value={policy.paybackMonths} min={1} step={1} evidence="user"
            onChange={(v) => setPolicy((p) => ({ ...p, paybackMonths: v }))} />
          <div className="field">
            <label htmlFor="bp-carbon">Carbon budget for this workload (optional) <EvidenceChip level="user" /></label>
            <div className="field-input">
              <input id="bp-carbon" type="number" min={0} step="any" value={policy.carbonKgPerMonth ?? ''}
                onChange={(e) => setPolicy((p) => ({ ...p, carbonKgPerMonth: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) }))} />
              <span className="unit">kg CO₂e a month</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="bp-option">Workforce option proposed</label>
            <select id="bp-option" value={policy.option} onChange={(e) => setPolicy((p) => ({ ...p, option: e.target.value as 'a' | 'b' }))}>
              <option value="a">{built.pack?.investment?.inputs.a.name ?? 'Option A'}</option>
              <option value="b">{built.pack?.investment?.inputs.b.name ?? 'Option B'}</option>
            </select>
          </div>
          <fieldset className="controls">
            <legend>Layer 1 controls in place (sponsor attests)</legend>
            {CONTROLS.map((c) => (
              <label key={c.id} className="check">
                <input type="checkbox" checked={policy.controls[c.id]} onChange={(e) => setControl(c.id, e.target.checked)} /> {c.label}
              </label>
            ))}
          </fieldset>
        </section>
      </div>

      {built.error && <p className="panel error" role="alert">{built.error}</p>}
      {built.pack && audit?.of === scenarios && <Sheet pack={built.pack} audit={audit} examples={usingExamples} />}
    </section>
  );
}

/* ------------------------------------------------------------- the page -- */

const STATUS_CLASS = { holds: 'good', depends: 'warn', fails: 'bad', 'not-measured': 'none', 'no-target': 'info' } as const;
const fmt = (x: number) => x.toLocaleString('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const pc = (x: number) => `${Math.round(x * 100)}%`;

function Sheet({ pack, audit, examples }: { pack: Pack; audit: { entries: AuditEntry[]; head: string }; examples: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const v = pack.value;
  const inv = pack.investment;
  const max = v && inv ? Math.max(Math.abs(v.reported), Math.abs(v.booked), 1e-9) : 1;

  return (
    <article id="board-sheet" className="board-sheet panel" aria-labelledby="bs-title">
      <header className="bs-head">
        <div>
          <p className="bs-kicker">AI investment board pack{examples && ' · worked example'}</p>
          <h2 id="bs-title">{pack.useCase?.inputs.useCaseName ?? inv?.inputs.a.name.replace(/^A: /, '') ?? 'AI programme'}</h2>
        </div>
        <p className="bs-meta">
          {today} · FiceCal v2<br />
          Pack fingerprint <code>{audit.head.slice(0, 16)}</code>
        </p>
      </header>

      <section className="bs-answer" aria-label="Answer">
        <p className="bs-q">Is AI delivering value we can book, and are its risks controlled?</p>
        <p className="bs-a">{pack.answer}</p>
      </section>

      <div className="bs-grid bs-top">
        <section aria-labelledby="bs-heat">
          <h3 id="bs-heat">Risk controls by AAPGF layer</h3>
          <table className="data heat">
            <thead><tr><th scope="col">Layer</th><th scope="col">Measure</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {pack.layers.map((l) => (
                <tr key={l.id}>
                  <th scope="row"><span className="bs-layer">{l.id}</span> {l.name}<span className="hint bs-question">{l.question}</span></th>
                  <td>{l.kpi}<span className="hint bs-rule">{l.rule}</span></td>
                  <td><span className={`status s-${STATUS_CLASS[l.status]}`}>{STATUS_TEXT[l.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="bs-value">
          <h3 id="bs-value">Value: reported vs bookable</h3>
          {v && inv ? (
            <>
              <ul className="bs-bars" aria-label={`${v.currency} ${v.unit}, over ${v.years} years`}>
                <Bar label="A cost-only report would show" sub={`Naive ROI ${pc(inv.result.naive.at.roi)}`} value={v.reported} max={max} unit={`${v.currency} ${v.unit}`} tone="naive" />
                <Bar label="Bookable after workforce costs and rework" sub={`WA-ROI ${pc(inv.chosen.at.roi)}`} value={v.booked} max={max} unit={`${v.currency} ${v.unit}`} tone="booked" />
              </ul>
              <p className="hint">
                Net value over {v.years} years at {pc(v.realisation)} benefit realisation, {inv.chosen.name}. The gap of {v.currency} {fmt(v.reported - v.booked)} {v.unit} is severance,
                reskilling, rework and other costs a cost-only view leaves out
                {inv.chosen.benefits.augmentationUplift ? ', net of the value of people working with AI' : ''}.
                {inv.chosen.breakEven === 0 ? ' It still breaks even if none of the planned automation savings arrive.' : inv.chosen.breakEven !== null ? ` It breaks even once ${pc(inv.chosen.breakEven)} of the planned automation savings arrive.` : ''}
              </p>
            </>
          ) : (
            <p className="hint">Load an Investment Case scenario to compare reported and bookable value.</p>
          )}
          {pack.claims && (
            <table className="data compact" aria-label="Value claims">
              <caption>
                Value claims: {pack.claims.currency} {Math.round(pack.claims.booked).toLocaleString('en-GB')} bookable of{' '}
                {Math.round(pack.claims.reported).toLocaleString('en-GB')} reported a year
                {pack.claims.realisation !== null && ` (${pc(pack.claims.realisation)})`}
              </caption>
              <tbody>
                {pack.claims.claims.map((c, k) => (
                  <tr key={k}>
                    <th scope="row">{c.name}</th>
                    <td>{Math.round(c.value).toLocaleString('en-GB')}</td>
                    <td><span className={`status s-${c.status === 'Booked' ? 'good' : 'warn'}`}>{c.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {pack.evidence && (
            <table className="data compact" aria-label="Measured value (VEST evidence)">
              <caption>
                Measured value ({pack.evidence.title}): {pack.evidence.booked} of {pack.evidence.claims} claims hold as Booked. Each role is its own view; do not add them up.
              </caption>
              <thead><tr><th scope="col">Workload and role</th><th scope="col">Booked</th><th scope="col">Reported</th><th scope="col">Return on cost</th></tr></thead>
              <tbody>
                {pack.evidence.report.workloads.flatMap((w) =>
                  w.lenses.map((l) => {
                    const amt = (x: number) => (/^[A-Z]{3}$/.test(l.unit) ? `${l.unit} ${Math.round(x).toLocaleString('en-GB')}` : `${Math.round(x).toLocaleString('en-GB')} ${l.unit}`);
                    const roi = l.roiBooked ?? l.roiReported;
                    return (
                      <tr key={`${w.workloadId}-${l.role}-${l.unit}`}>
                        <th scope="row">{w.workloadId} · {l.role}</th>
                        <td>{amt(l.booked)}</td>
                        <td>{amt(l.reported)}</td>
                        <td>{roi === null ? 'n/a' : `${pc(roi)}${l.roiBooked === null ? ' (reported)' : ''}`}</td>
                      </tr>
                    );
                  }),
                )}
              </tbody>
            </table>
          )}
          {pack.useCase && (
            <p className="hint">
              Unit economics ({pack.useCase.inputs.useCaseName}): saves {pack.useCase.inputs.currency} {Math.round(pack.useCase.result.monthlySaving.value).toLocaleString('en-GB')} a month (range{' '}
              {Math.round(pack.useCase.result.monthlySaving.low).toLocaleString('en-GB')} to {Math.round(pack.useCase.result.monthlySaving.high).toLocaleString('en-GB')}).
            </p>
          )}
        </section>
      </div>

      <div className="bs-grid">
        <section aria-labelledby="bs-assume">
          <h3 id="bs-assume">Key assumptions and their evidence</h3>
          <table className="data compact">
            <tbody>
              {pack.assumptions.map((a) => (
                <tr key={a.label}>
                  <th scope="row">{a.label}</th>
                  <td>{a.value}</td>
                  <td title={a.source}><EvidenceChip level={a.evidence} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="bs-audit">
          <h3 id="bs-audit">Audit log of scenario versions</h3>
          <table className="data compact">
            <thead><tr><th scope="col">Saved</th><th scope="col">Scenario</th><th scope="col">Fingerprint</th><th scope="col">Check</th></tr></thead>
            <tbody>
              {audit.entries.map((e) => (
                <tr key={e.hash + e.createdAt}>
                  <td className="nowrap">{e.createdAt.slice(0, 16).replace('T', ' ')}</td>
                  <td>{e.title}</td>
                  <td><code>{e.hash.slice(0, 10)}</code></td>
                  <td className={e.verified ? 'ok-note' : 'warn'}>
                    {e.verified ? 'Verified' : 'Changed after saving'}
                    {e.link === 'linked' && ' · follows earlier version'}
                    {e.link === 'gap' && <span className="warn"> · earlier version missing</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">
            Each version is chained to the one before it with SHA-256. The pack fingerprint changes if any version is altered, removed or added, so the
            board can confirm it saw the same evidence that was reviewed.
          </p>
        </section>
      </div>

      <footer className="bs-foot hint">
        Decision support, not accounting advice. Statuses follow the rule shown under each measure. Evidence labels: Cited (peer-reviewed or official),
        Practitioner (industry or vendor), Assumed (no source yet), Your input. Method: github.com/duksh/ficecal, docs/model-spec.md §7d.
      </footer>

      <p className="no-print bs-actions">
        <button type="button" onClick={() => window.print()}>Print or save as PDF</button>{' '}
        <button type="button" className="secondary" onClick={() => downloadHtml(audit.head)}>Download as HTML</button>
      </p>
    </article>
  );
}

function Bar({ label, sub, value, max, unit, tone }: { label: string; sub: string; value: number; max: number; unit: string; tone: string }) {
  const w = Math.min(100, (Math.abs(value) / max) * 100);
  return (
    <li>
      <span className="bs-bar-label">{label} <span className="hint">{sub}</span></span>
      <span className="bs-bar-track"><span className={`bs-bar-fill ${tone}${value < 0 ? ' neg' : ''}`} style={{ width: `${w}%` }} /></span>
      <span className="bs-bar-value">{value < 0 ? '−' : ''}{fmt(Math.abs(value))} <span className="hint">{unit}</span></span>
    </li>
  );
}

/** A standalone copy of the page: the sheet's markup plus this site's styles, no scripts. */
function downloadHtml(head: string) {
  const sheet = document.getElementById('board-sheet');
  if (!sheet) return;
  const css = [...document.styleSheets]
    .flatMap((s) => {
      try {
        return [...s.cssRules].map((r) => r.cssText);
      } catch {
        return [];
      }
    })
    .join('\n');
  const clone = sheet.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print').forEach((n) => n.remove());
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>FiceCal board pack ${head.slice(0, 8)}</title><style>${css}</style></head><body><main>${clone.outerHTML}</main></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `ficecal-board-pack-${head.slice(0, 8)}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
