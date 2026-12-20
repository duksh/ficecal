import { useEffect, useId, useState } from 'react';
import { susScore } from '@ficecal/engine';
import {
  CRITERIA, CROSS_CUTTING, COSO_CATEGORIES, DISCIPLINES, EXPERIENCE, LAYERS, SUS_ITEMS, TASKS, TASK_OUTCOMES,
  ICVI_KEEP, INSTRUMENT_ID, INSTRUMENT_VERSION, analysePanel, emptyResponse, panelToMarkdown, parseResponse, progress, responsesToCsv, sealResponse, validCode, verifyResponse,
  type PanelAnalysis, type Placement, type ReviewResponse, type TaskOutcome,
} from '../lib/review';
import { pct } from '../lib/format';
import { readText } from '../lib/readText';
import { FICECAL_RELEASE } from '../lib/release';

const DRAFT_KEY = 'ficecal.expert-review.draft.v1';

function loadDraft(): ReviewResponse {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const r = parseResponse(raw);
      // A draft saved before a task was added gets blank answers for it.
      return { ...r, tasks: { ...emptyResponse().tasks, ...r.tasks } };
    }
  } catch {
    /* no storage, or an old draft: start fresh */
  }
  return emptyResponse(new Date().toISOString(), FICECAL_RELEASE);
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Activity 3 expert evaluation: panellists fill it in; the researcher analyses the exported files. */
export function ExpertReview() {
  const [mode, setMode] = useState<'take-part' | 'analyse'>('take-part');
  return (
    <section aria-labelledby="er-title" className="screen">
      <header className="screen-head">
        <h1 id="er-title">Expert review</h1>
        <p>
          The structured evaluation of the AAPGF framework and of FiceCal, for the research panel (DBA research, Activity 3).
          Your answers stay in this browser until you download them.
        </p>
        <p className="hint">FiceCal release {FICECAL_RELEASE} · instrument {INSTRUMENT_ID} v{INSTRUMENT_VERSION}</p>
      </header>
      <div className="mode-switch" role="group" aria-label="Who are you?">
        <button type="button" aria-pressed={mode === 'take-part'} className={mode === 'take-part' ? '' : 'secondary'} onClick={() => setMode('take-part')}>I am a panel member</button>
        <button type="button" aria-pressed={mode === 'analyse'} className={mode === 'analyse' ? '' : 'secondary'} onClick={() => setMode('analyse')}>I am the researcher</button>
      </div>
      {mode === 'take-part' ? <TakePart /> : <Analyse />}
    </section>
  );
}

/* ------------------------------------------------------------ panellist -- */

function TakePart() {
  const [r, setR] = useState<ReviewResponse>(loadDraft);
  const [status, setStatus] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(r));
    } catch {
      /* storage full or blocked: the form still works, it just will not survive a reload */
    }
  }, [r]);

  const up = (f: (d: ReviewResponse) => void) =>
    setR((prev) => {
      const next = structuredClone(prev);
      f(next);
      return next;
    });
  const [done, total] = progress(r);
  const codeOk = validCode(r.participant.code);

  async function exportFile() {
    if (!r.consent) return setStatus('Please tick the consent box in section 1 first.');
    if (!codeOk) return setStatus('Please enter the participant code from your information sheet in section 1 (letters, numbers and dashes only).');
    const sealed = await sealResponse(r);
    download(`ficecal-review-${sealed.participant.code}-${sealed.hash!.slice(0, 8)}.json`, JSON.stringify(sealed, null, 2), 'application/json');
    setStatus(`Downloaded. Fingerprint ${sealed.hash!.slice(0, 12)}…. Send this file to the researcher as described in your information sheet.`);
  }

  return (
    <>
      <section className="panel" aria-labelledby="er-about">
        <h2 id="er-about">1. About this review</h2>
        <ul>
          <li>It takes about 45 minutes: three short tasks in FiceCal, then ratings of the five framework layers and a usability questionnaire.</li>
          <li>It is anonymous. Use the participant code the researcher gave you, never your name. Comments should not name people or organisations.</li>
          <li>Nothing is sent anywhere. Your answers are saved in this browser as you go, and you download them as a file at the end.</li>
          <li>Answer "Can't judge" whenever a question is outside your expertise. That is useful information, not a gap.</li>
        </ul>
        <label className="check">
          <input type="checkbox" checked={r.consent} onChange={(e) => up((d) => void (d.consent = e.target.checked))} />
          I have read the participant information sheet from the researcher, and I agree to take part.
        </label>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="er-code">Participant code</label>
            <input id="er-code" type="text" maxLength={12} autoComplete="off" value={r.participant.code} aria-describedby="er-code-hint"
              onChange={(e) => up((d) => void (d.participant.code = e.target.value.trim()))} />
            <p id="er-code-hint" className="hint">{r.participant.code && !codeOk ? 'Letters, numbers and dashes only, up to 12 characters.' : 'For example P07.'}</p>
          </div>
          <Select label="Main discipline" value={r.participant.discipline} options={DISCIPLINES} onChange={(v) => up((d) => void (d.participant.discipline = v))} />
          <Select label="Years of experience in it" value={r.participant.experience} options={EXPERIENCE} onChange={(v) => up((d) => void (d.participant.experience = v))} />
          <div className="field">
            <label htmlFor="er-sector">Sector (optional)</label>
            <input id="er-sector" type="text" maxLength={40} value={r.participant.sector} onChange={(e) => up((d) => void (d.participant.sector = e.target.value))} />
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="er-tasks">
        <h2 id="er-tasks">2. Four tasks in FiceCal</h2>
        <p className="hint">Each link opens FiceCal in a new tab, so this form stays open. Work through the steps, then come back and answer.</p>
        {TASKS.map((t, k) => {
          const a = r.tasks[t.id];
          return (
            <article key={t.id} className="task">
              <h3>Task {k + 1}: {t.title}</h3>
              <ol>{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>
              <p><a href={`${window.location.pathname}${t.route}`} target="_blank" rel="noopener">Open the screen for task {k + 1} in a new tab</a></p>
              <Choice legend="Did you finish the task?" name={`${t.id}-outcome`} value={a.outcome}
                options={TASK_OUTCOMES.map((o) => ({ value: o, label: { completed: 'Yes', partly: 'Partly', 'not-completed': 'No' }[o] }))}
                onChange={(v) => up((d) => void (d.tasks[t.id].outcome = v as TaskOutcome))} />
              <Choice legend={t.check.question} name={`${t.id}-check`} value={a.check} vertical
                options={t.check.options.map((label, i) => ({ value: i, label }))}
                onChange={(v) => up((d) => void (d.tasks[t.id].check = v as number))} />
              <Scale legend="Overall, how easy or difficult was this task?" name={`${t.id}-ease`} value={a.ease} points={7}
                low="Very difficult" high="Very easy" onChange={(v) => up((d) => void (d.tasks[t.id].ease = v))} />
              <Text label="Anything confusing or missing? (optional)" value={a.comment} onChange={(v) => up((d) => void (d.tasks[t.id].comment = v))} />
            </article>
          );
        })}
      </section>

      <section className="panel" aria-labelledby="er-layers">
        <h2 id="er-layers">3. The five AAPGF layers</h2>
        <p className="hint">
          Rate each layer of the framework, and how well FiceCal puts it into practice. Ratings use four points so that the content validity index can be computed.
        </p>
        {LAYERS.map((l) => {
          const a = r.layers[l.id];
          return (
            <details key={l.id} className="layer" open={l.id === 'L1'}>
              <summary><strong>Layer {l.id.slice(1)}: {l.name}</strong> <span className="range">{Object.values(a.ratings).filter((x) => x !== null).length} of {CRITERIA.length} rated</span></summary>
              <p>{l.summary}</p>
              <p className="hint"><strong>In FiceCal:</strong> {l.inFiceCal}</p>
              {CRITERIA.map((c) => (
                <Scale key={c.id} legend={`${c.label}: ${c.question}`} name={`${l.id}-${c.id}`} value={a.ratings[c.id]} points={4} anchors={c.anchors} cantJudge
                  onChange={(v) => up((d) => void (d.layers[l.id].ratings[c.id] = v))} />
              ))}
              <Choice legend={`Risk: the proposal says this layer mainly addresses "${l.coso}" (COSO). Do you agree?`} name={`${l.id}-coso`}
                value={a.cosoConfirm === null ? null : a.cosoConfirm ? 'yes' : 'no'}
                options={[{ value: 'yes', label: 'Agree' }, { value: 'no', label: 'Disagree' }]}
                onChange={(v) => up((d) => void (d.layers[l.id].cosoConfirm = v === 'yes'))} />
              {a.cosoConfirm === false && (
                <fieldset className="choice">
                  <legend>Which risk categories does it mainly address, in your view? Choose up to two.</legend>
                  {COSO_CATEGORIES.map((cat) => (
                    <label key={cat} className="check">
                      <input type="checkbox" checked={a.cosoAlternative.includes(cat)} disabled={!a.cosoAlternative.includes(cat) && a.cosoAlternative.length >= 2}
                        onChange={(e) => up((d) => {
                          const list = d.layers[l.id].cosoAlternative;
                          d.layers[l.id].cosoAlternative = e.target.checked ? [...list, cat] : list.filter((x) => x !== cat);
                        })} />
                      {cat}
                    </label>
                  ))}
                </fieldset>
              )}
              <Text label={`Comments on Layer ${l.id.slice(1)} (optional)`} value={a.comment} onChange={(v) => up((d) => void (d.layers[l.id].comment = v))} />
            </details>
          );
        })}
      </section>

      <section className="panel" aria-labelledby="er-cross">
        <h2 id="er-cross">4. Cross-cutting properties and the five-layer structure</h2>
        {CROSS_CUTTING.map((x) => {
          const a = r.crossCutting[x.id];
          return (
            <article key={x.id} className="task">
              <h3>{x.name}</h3>
              <p>{x.summary}</p>
              <Scale legend={`How relevant is ${x.name.toLowerCase()} to governing agentic AI investment?`} name={`${x.id}-rel`} value={a.relevance} points={4}
                anchors={CRITERIA[0]!.anchors} cantJudge onChange={(v) => up((d) => void (d.crossCutting[x.id].relevance = v))} />
              <Choice legend="Where should it sit in the framework?" name={`${x.id}-place`} value={a.placement} vertical
                options={[
                  { value: 'cross-cutting', label: 'Across all layers, as proposed' },
                  { value: 'own-layer', label: 'As a layer of its own' },
                  { value: 'not-needed', label: 'It is not needed in the framework' },
                ]}
                onChange={(v) => up((d) => void (d.crossCutting[x.id].placement = v as Placement))} />
              <Text label="Why? (optional)" value={a.comment} onChange={(v) => up((d) => void (d.crossCutting[x.id].comment = v))} />
            </article>
          );
        })}
        <Scale legend="“Five layers is the right structure for this framework: not fewer, not more.”" name="five-layers" value={r.fiveLayers.agreement} points={5}
          low="Strongly disagree" high="Strongly agree" onChange={(v) => up((d) => void (d.fiveLayers.agreement = v))} />
        <Text label="What would you merge, split, add or remove? (optional)" value={r.fiveLayers.comment} onChange={(v) => up((d) => void (d.fiveLayers.comment = v))} />
      </section>

      <section className="panel" aria-labelledby="er-sus">
        <h2 id="er-sus">5. Using FiceCal</h2>
        <p className="hint">The System Usability Scale (see Lewis, 2018). Answer quickly; your first reaction is what counts.</p>
        {SUS_ITEMS.map((item, i) => (
          <Scale key={item} legend={`${i + 1}. ${item}`} name={`sus-${i}`} value={r.sus[i] ?? null} points={5} low="Strongly disagree" high="Strongly agree"
            onChange={(v) => up((d) => void (d.sus[i] = v))} />
        ))}
      </section>

      <section className="panel" aria-labelledby="er-open">
        <h2 id="er-open">6. Your views</h2>
        <Text long label="What is missing from the framework or from FiceCal?" value={r.open.missing} onChange={(v) => up((d) => void (d.open.missing = v))} />
        <Text long label="What would stop an organisation like yours from using it?" value={r.open.barriers} onChange={(v) => up((d) => void (d.open.barriers = v))} />
        <Text long label="Anything else?" value={r.open.other} onChange={(v) => up((d) => void (d.open.other = v))} />
      </section>

      <section className="panel answer" aria-labelledby="er-finish">
        <h2 id="er-finish">7. Finish</h2>
        <p>
          You have answered <strong>{done}</strong> of <strong>{total}</strong> rated questions
          {susScore(r.sus) !== null && <> (your usability score: {susScore(r.sus)} out of 100)</>}. Unanswered questions are fine.
        </p>
        <p>
          <button type="button" onClick={exportFile}>Download my answers</button>{' '}
          {confirmClear ? (
            <>
              <button type="button" className="secondary" onClick={() => { setR(emptyResponse(new Date().toISOString(), FICECAL_RELEASE)); setConfirmClear(false); setStatus('Cleared.'); }}>Yes, clear everything</button>{' '}
              <button type="button" className="link" onClick={() => setConfirmClear(false)}>Keep my answers</button>
            </>
          ) : (
            <button type="button" className="secondary" onClick={() => setConfirmClear(true)}>Clear my answers</button>
          )}
        </p>
        <p role="status">{status}</p>
        <p className="note">
          The file holds only what you entered here and a SHA-256 fingerprint, so the researcher can show that it was not changed after you sent it.
        </p>
      </section>
    </>
  );
}

/* ---------------------------------------------------------------- inputs -- */

function Choice<T extends string | number>({ legend, name, value, options, onChange, vertical }: {
  legend: string; name: string; value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void; vertical?: boolean;
}) {
  return (
    <fieldset className={`choice${vertical ? ' vertical' : ''}`}>
      <legend>{legend}</legend>
      {options.map((o) => (
        <label key={String(o.value)}>
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} /> {o.label}
        </label>
      ))}
    </fieldset>
  );
}

function Scale({ legend, name, value, points, anchors, low, high, cantJudge, onChange }: {
  legend: string; name: string; value: number | null; points: number; anchors?: readonly string[]; low?: string; high?: string; cantJudge?: boolean;
  onChange: (v: number | null) => void;
}) {
  const [judged, setJudged] = useState(false);
  const isCant = cantJudge && value === null && judged;
  return (
    <fieldset className="choice scale">
      <legend>{legend}</legend>
      {Array.from({ length: points }, (_, i) => i + 1).map((p) => (
        <label key={p}>
          <input type="radio" name={name} checked={value === p} onChange={() => { setJudged(false); onChange(p); }} />{' '}
          {anchors ? <>{p} <span className="range">{anchors[p - 1]}</span></> : <>{p}{p === 1 && low && <span className="range"> {low}</span>}{p === points && high && <span className="range"> {high}</span>}</>}
        </label>
      ))}
      {cantJudge && (
        <label>
          <input type="radio" name={name} checked={isCant} onChange={() => { setJudged(true); onChange(null); }} /> Can't judge
        </label>
      )}
    </fieldset>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </div>
  );
}

function Text({ label, value, onChange, long }: { label: string; value: string; onChange: (v: string) => void; long?: boolean }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={long ? 4 : 2} maxLength={2000} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/* ------------------------------------------------------------ researcher -- */

const ix = (x: number | null) => (x === null ? 'n/a' : x.toFixed(2));
const RATING_TONE = { excellent: 'good', good: 'good', fair: 'warn', poor: 'bad' } as const;

function Analyse() {
  const [files, setFiles] = useState<{ name: string; r: ReviewResponse; verified: boolean }[]>([]);
  const [errors, setErrors] = useState<string[]>([]);

  async function load(list: File[]) {
    const ok: typeof files = [];
    const bad: string[] = [];
    for (const f of list) {
      try {
        const r = parseResponse(await readText(f));
        ok.push({ name: f.name, r, verified: await verifyResponse(r) });
      } catch (e) {
        bad.push(`${f.name}: ${e instanceof Error ? e.message : 'could not be read'}`);
      }
    }
    setFiles((prev) => {
      const byCode = new Map(prev.map((x) => [x.r.participant.code, x]));
      for (const x of ok) byCode.set(x.r.participant.code, x);
      return [...byCode.values()];
    });
    setErrors(bad);
  }

  const a = files.length ? analysePanel(files.map((f) => f.r)) : null;
  const unverified = files.filter((f) => !f.verified);

  return (
    <>
      <section className="panel" aria-labelledby="an-load">
        <h2 id="an-load">Load the panel's answer files</h2>
        <p>Choose every <code>ficecal-review-…json</code> file you received. They are read in this browser only. A later file with the same participant code replaces the earlier one.</p>
        <p>
          <input id="an-files" className="visually-hidden" type="file" accept=".json,application/json" multiple
            onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void load(fs); }} />
          <label className="button-like" htmlFor="an-files">Choose answer files</label>{' '}
          {files.length > 0 && <button type="button" className="secondary" onClick={() => { setFiles([]); setErrors([]); }}>Remove all</button>}
        </p>
        {errors.length > 0 && <div className="error" role="alert"><ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
        {files.length > 0 && (
          <p role="status">
            {files.length} response{files.length === 1 ? '' : 's'} loaded: {files.map((f) => f.r.participant.code).join(', ')}.{' '}
            {unverified.length === 0
              ? 'Every fingerprint matches: no file was changed after it was downloaded.'
              : <strong className="warn">The fingerprint does not match for {unverified.map((f) => f.r.participant.code).join(', ')}: those files were changed after download.</strong>}
          </p>
        )}
      </section>
      {a && (
        <PanelResults
          a={a}
          onCsv={() => download(`ficecal-review-panel-${files.length}.csv`, responsesToCsv(files.map((f) => f.r)), 'text/csv')}
          onTables={() => download(`ficecal-review-panel-${files.length}-tables.md`, panelToMarkdown(files.map((f) => f.r), a), 'text/markdown')}
        />
      )}
    </>
  );
}

function PanelResults({ a, onCsv, onTables }: { a: PanelAnalysis; onCsv: () => void; onTables: () => void }) {
  return (
    <>
      <section className="panel answer" aria-labelledby="an-summary">
        <h2 id="an-summary">Panel summary</h2>
        <dl className="kpis">
          <div><dt>Experts</dt><dd>{a.n}</dd></div>
          <div><dt>Relevance S-CVI/Ave</dt><dd>{ix(a.scale.relevance)}</dd></div>
          <div><dt>Mean SUS score</dt><dd>{a.sus.mean === null ? 'n/a' : `${a.sus.mean.toFixed(1)}${a.sus.sd !== null ? ` (SD ${a.sus.sd.toFixed(1)})` : ''}`}</dd></div>
          <div><dt>“Five layers is right”</dt><dd>{a.fiveLayers.mean === null ? 'n/a' : `${a.fiveLayers.mean.toFixed(1)} of 5`}</dd></div>
        </dl>
        <p className="hint">Disciplines: {Object.entries(a.disciplines).map(([k, v]) => `${k} ${v}`).join(', ') || 'not given'}.</p>
        <p><button type="button" onClick={onCsv}>Download all answers as CSV</button> <span className="hint">One row per expert and item, for R, SPSS or Excel.</span></p>
        <p>
          <button type="button" className="secondary" onClick={onTables}>Download results tables for the thesis</button>{' '}
          <span className="hint">Markdown tables with the keep-or-revise decision for every item, and the free-text answers grouped by question.</span>
        </p>
      </section>

      <section className="panel" aria-labelledby="an-cvi">
        <h2 id="an-cvi">Content validity by layer</h2>
        <div className="table-scroll">
          <table className="data">
            <caption>Item content validity index (I-CVI) and modified kappa rating</caption>
            <thead>
              <tr><th scope="col">Layer</th>{CRITERIA.map((c) => <th key={c.id} scope="col">{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {LAYERS.map((l) => (
                <tr key={l.id}>
                  <th scope="row">{l.id} {l.name}</th>
                  {CRITERIA.map((c) => {
                    const v = a.validity[l.id][c.id];
                    return (
                      <td key={c.id}>
                        {ix(v.index)} {v.rating && <span className={`chip tone-${RATING_TONE[v.rating]}`}>{v.rating}</span>}
                        {v.index !== null && v.index < ICVI_KEEP && <> <span className="chip tone-warn">revise</span></>}
                        <span className="range"> n={v.n}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <th scope="row">S-CVI/Ave</th>
                {CRITERIA.map((c) => <td key={c.id}><strong>{ix(a.scale[c.id])}</strong></td>)}
              </tr>
            </tbody>
          </table>
        </div>
        <details className="why">
          <summary>How to read this</summary>
          <ul>
            <li>I-CVI is the share of experts who rated 3 or 4. “Can't judge” answers are left out, so n can differ by item.</li>
            <li>The rating uses the modified kappa κ*, which corrects for agreement by chance: excellent ≥ 0.74, good 0.60 to 0.73, fair 0.40 to 0.59, poor below 0.40 (Almanasreh, Moles and Chen, 2019).</li>
            <li>With six or more experts, an I-CVI of 0.78 or more is the usual bar and an S-CVI/Ave of 0.90 or more is excellent (Yusoff, 2019). Items below 0.78 are marked “revise”, even when κ* reads “good”: κ* says the agreement is not chance, I-CVI says whether enough experts agree.</li>
            <li>The method is strictly defined for relevance. For the other criteria the same index is a useful agreement measure, and should be reported as such.</li>
          </ul>
        </details>
      </section>

      <section className="panel" aria-labelledby="an-coso">
        <h2 id="an-coso">COSO cross-walk (proposal Table 4)</h2>
        <table className="data">
          <caption className="visually-hidden">Share of experts who confirm each layer's proposed COSO risk category</caption>
          <thead><tr><th scope="col">Layer</th><th scope="col">Proposed category</th><th scope="col">Confirmed</th><th scope="col">Those who disagree chose</th></tr></thead>
          <tbody>
            {LAYERS.map((l) => {
              const c = a.coso[l.id];
              return (
                <tr key={l.id}>
                  <th scope="row">{l.id} {l.name}</th>
                  <td>{l.coso}</td>
                  <td>{c.confirm.share === null ? 'n/a' : `${pct(c.confirm.share)} (${c.confirm.yes} of ${c.confirm.n})`}</td>
                  <td>{Object.entries(c.alternatives).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', ') || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="panel" aria-labelledby="an-cross">
        <h2 id="an-cross">Cross-cutting properties and structure</h2>
        <table className="data">
          <caption className="visually-hidden">Relevance and preferred placement of the cross-cutting properties</caption>
          <thead><tr><th scope="col">Property</th><th scope="col">Relevance I-CVI</th><th scope="col">Across all layers</th><th scope="col">Own layer</th><th scope="col">Not needed</th></tr></thead>
          <tbody>
            {CROSS_CUTTING.map((x) => {
              const c = a.crossCutting[x.id];
              return (
                <tr key={x.id}>
                  <th scope="row">{x.name}</th>
                  <td>{ix(c.relevance.index)}</td>
                  <td>{c.placement['cross-cutting'] ?? 0}</td>
                  <td>{c.placement['own-layer'] ?? 0}</td>
                  <td>{c.placement['not-needed'] ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          “Five layers is the right structure”: mean {a.fiveLayers.mean === null ? 'n/a' : a.fiveLayers.mean.toFixed(2)} on 1 to 5
          {a.fiveLayers.sd !== null && <>, SD {a.fiveLayers.sd.toFixed(2)}</>}, n = {a.fiveLayers.n}.
        </p>
      </section>

      <section className="panel" aria-labelledby="an-tasks">
        <h2 id="an-tasks">Tasks and usability</h2>
        <table className="data">
          <caption className="visually-hidden">Task completion, check answers and ease</caption>
          <thead><tr><th scope="col">Task</th><th scope="col">Finished</th><th scope="col">Check answered correctly</th><th scope="col">Ease (1 to 7)</th></tr></thead>
          <tbody>
            {TASKS.map((t, k) => {
              const x = a.tasks[t.id];
              return (
                <tr key={t.id}>
                  <th scope="row">{k + 1}. {t.title}</th>
                  <td>{x.completed.share === null ? 'n/a' : `${pct(x.completed.share)} (${x.completed.yes} of ${x.completed.n})`}</td>
                  <td>{x.correct.share === null ? 'n/a' : `${pct(x.correct.share)} (${x.correct.yes} of ${x.correct.n})`}</td>
                  <td>{x.ease.mean === null ? 'n/a' : x.ease.mean.toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="hint">
          SUS: mean {a.sus.mean === null ? 'n/a' : a.sus.mean.toFixed(1)} (n = {a.sus.n}, complete questionnaires only). About 68 is average (Lewis, 2018).
          Task ease is a single 7-point question asked after each task.
        </p>
      </section>
    </>
  );
}
