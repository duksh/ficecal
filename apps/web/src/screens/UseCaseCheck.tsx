import { useMemo, useState } from 'react';
import { sealScenario, ENGINE_VERSION, SCENARIO_SCHEMA_VERSION } from '@ficecal/engine';
import { NumberField } from '../components/NumberField';
import { EvidenceChip } from '../components/EvidenceChip';
import { CostLadder } from '../components/CostLadder';
import { CarbonPanel } from '../components/CarbonPanel';
import { BigTPanel } from '../components/BigTPanel';
import { PricePicker, ModelComparison } from '../components/PricePicker';
import { priceKey } from '../lib/prices';
import { EXAMPLE_INPUTS, evaluateUseCase, InputError, type DemandSettings, type UseCaseInputs, type UseCaseResult } from '../lib/useCase';
import { money, months, pct } from '../lib/format';

export function UseCaseCheck() {
  const [inputs, setInputs] = useState<UseCaseInputs>(EXAMPLE_INPUTS);
  const set = <K extends keyof UseCaseInputs>(k: K, v: UseCaseInputs[K]) => setInputs((p) => ({ ...p, [k]: v }));

  const outcome = useMemo((): { result?: UseCaseResult; error?: string } => {
    try {
      return { result: evaluateUseCase(inputs) };
    } catch (e) {
      return { error: e instanceof InputError ? e.message : 'Something in the inputs could not be calculated.' };
    }
  }, [inputs]);

  return (
    <section aria-labelledby="ucc-title" className="screen">
      <header className="screen-head">
        <h1 id="ucc-title">AI Use-Case Check</h1>
        <p>
          Is this AI use case worth it? Enter what you know. FiceCal works out the cost per task and per successful outcome,
          compares it with doing the work by hand, and suggests what to improve first.
        </p>
      </header>

      <div className="ucc-grid">
        <form className="panel inputs" aria-label="Use case inputs" onSubmit={(e) => e.preventDefault()}>
          <h2>1. Your use case</h2>
          <div className="field">
            <label htmlFor="uc-name">What does the AI do?</label>
            <input id="uc-name" type="text" value={inputs.useCaseName} onChange={(e) => set('useCaseName', e.target.value)} />
          </div>
          <NumberField label="Tasks per month" value={inputs.tasksPerMonth} onChange={(v) => set('tasksPerMonth', v)} min={0} step={100} evidence="user"
            hint="For example, tickets answered, invoices processed or reports drafted." />
          <NumberField label="Human cost per task" unit={inputs.currency} value={inputs.humanCostPerTask} onChange={(v) => set('humanCostPerTask', v)} min={0} evidence="user"
            hint="Fully loaded staff cost of doing one task by hand today." />
          <NumberField label="AI success rate" percent value={inputs.successRate} onChange={(v) => set('successRate', v)} min={1} max={100} step={1} evidence="assumed"
            hint="Share of tasks the AI gets right with no human redo. Measure this in a pilot; failed tasks fall back to a person." />
          <NumberField label="One-off setup cost" unit={inputs.currency} value={inputs.setupCost} onChange={(v) => set('setupCost', v)} min={0} evidence="user"
            hint="Build, integration and testing before go-live." />

          <details className="expert">
            <summary>Expert mode: tokens, prices and assumptions</summary>
            <p className="note">
              The example prices are <strong>illustrative</strong>, not a quote. Pick a model from the dated catalogue or type your provider's current prices.
              Token types follow FOCUS 1.5 (TokenDirection, TokenCacheAction).
            </p>
            <h3>Agent behaviour</h3>
            <NumberField label="Model calls per task, per agent (k)" value={inputs.callsPerTask} onChange={(v) => set('callsPerTask', v)} min={0} step={1} evidence="assumed"
              hint="Agents often call the model several times per task (plan, look up, check, answer)." />
            <NumberField label="Agent depth (a)" value={inputs.agentDepth ?? 1} onChange={(v) => set('agentDepth', v)} min={1} step={1} evidence="assumed"
              hint="1 = one agent. 2 = the agent hands work to sub-agents, each making its own calls. Total calls = k × a." />
            <div className="field checkbox">
              <label>
                <input type="checkbox" checked={inputs.hasHardLimit ?? true} onChange={(e) => set('hasHardLimit', e.target.checked)} />{' '}
                There is a hard stop (maximum steps, spend cap per task or timeout)
              </label>
            </div>
            <h3>Tokens per call</h3>
            {(
              [
                ['inputUncached', 'Input tokens (not cached)'],
                ['cacheRead', 'Input tokens read from cache'],
                ['cacheWrite', 'Input tokens written to cache'],
                ['output', 'Output tokens (visible answer)'],
                ['reasoning', 'Reasoning tokens (hidden thinking)'],
              ] as const
            ).map(([k, label]) => (
              <NumberField key={k} label={label} value={inputs.tokensPerCall[k] ?? 0} min={0} step={100} evidence="assumed"
                onChange={(v) => set('tokensPerCall', { ...inputs.tokensPerCall, [k]: v })} />
            ))}
            <h3>Prices per 1 million tokens (USD)</h3>
            <PricePicker
              inputs={inputs}
              onPick={(e) =>
                setInputs((p) =>
                  e
                    ? { ...p, priceModel: priceKey(e), pricesUsd: { inputPerM: e.inputPerM, cacheReadPerM: e.cacheReadPerM, cacheWritePerM: e.cacheWritePerM ?? e.inputPerM, outputPerM: e.outputPerM } }
                    : { ...p, priceModel: undefined },
                )
              }
            />
            {(
              [
                ['inputPerM', 'Input'],
                ['cacheReadPerM', 'Cached input'],
                ['cacheWritePerM', 'Cache write'],
                ['outputPerM', 'Output and reasoning'],
              ] as const
            ).map(([k, label]) => (
              <NumberField key={k} label={label} unit="USD" value={inputs.pricesUsd[k] ?? inputs.pricesUsd.inputPerM} min={0} evidence={inputs.priceModel ? 'practitioner' : 'assumed'}
                onChange={(v) => setInputs((p) => ({ ...p, priceModel: undefined, pricesUsd: { ...p.pricesUsd, [k]: v } }))} />
            ))}
            <ModelComparison inputs={inputs} />
            <h3>Money and total cost of AI</h3>
            <div className="field">
              <label htmlFor="uc-cur">Currency</label>
              <input id="uc-cur" type="text" maxLength={3} value={inputs.currency} onChange={(e) => set('currency', e.target.value.toUpperCase())} />
            </div>
            <NumberField label={`${inputs.currency} per 1 USD`} value={inputs.fxRate} onChange={(v) => set('fxRate', v)} min={0} evidence="assumed"
              hint="Example rate. Enter today's rate from your bank or the Bank of Mauritius." />
            <NumberField label="Tokens as share of total AI cost" percent value={inputs.tokenShareOfTCA.value} min={1} max={100} step={1} evidence="practitioner"
              onChange={(v) => set('tokenShareOfTCA', { ...inputs.tokenShareOfTCA, value: v })}
              hint="Orchestration, retrieval, evaluations, guardrails and people usually cost more than the tokens. Tokenomics Foundation (2026, provisional) suggests tokens are often 10–25% of the total." />
          </details>
        </form>

        <div className="results" aria-live="polite">
          {outcome.error && (
            <div className="panel error" role="alert">
              {outcome.error}
            </div>
          )}
          {outcome.result && <Results inputs={inputs} r={outcome.result} onCarbon={(c) => set('carbon', c)} onDemand={(d) => set('demand', d)} />}
        </div>
      </div>
    </section>
  );
}

function Results({ inputs, r, onCarbon, onDemand }: { inputs: UseCaseInputs; r: UseCaseResult; onCarbon: (c: NonNullable<UseCaseInputs['carbon']>) => void; onDemand: (d: DemandSettings) => void }) {
  const c = inputs.currency;
  const r0 = (x: number) => money(x, c);
  const verdictText = {
    saves: 'Likely to save money',
    'costs-more': 'Likely to cost more than doing it by hand',
    marginal: 'Too close to call: depends on assumptions',
  }[r.verdict];

  return (
    <>
      <section className={`panel answer verdict-${r.verdict}`} aria-labelledby="answer-title">
        <h2 id="answer-title">Answer</h2>
        <p className="verdict">{verdictText}</p>
        <p className="headline">
          Each successful {inputs.useCaseName.toLowerCase() || 'task'} costs <strong>{r0(r.costPerOutcome.value)}</strong>{' '}
          <span className="range">(range {r0(r.costPerOutcome.low)}–{r0(r.costPerOutcome.high)})</span> with AI, against{' '}
          <strong>{r0(r.humanCostPerTask)}</strong> by hand.
        </p>
        <dl className="kpis">
          <div>
            <dt>Monthly saving</dt>
            <dd>
              {r0(r.monthlySaving.value)} <span className="range">({r0(r.monthlySaving.low)} to {r0(r.monthlySaving.high)})</span>
            </dd>
          </div>
          <div>
            <dt>Payback</dt>
            <dd>
              {months(r.paybackMonths.value)}{' '}
              <span className="range">({months(r.paybackMonths.low)} to {months(r.paybackMonths.high)})</span>
            </dd>
          </div>
          <div>
            <dt>Prompt-cache hit rate</dt>
            <dd>{pct(r.cacheHitRate)}</dd>
          </div>
          <div>
            <dt>Cache cost efficiency</dt>
            <dd>{r.cacheCostEfficiency === null ? 'n/a' : pct(r.cacheCostEfficiency)}</dd>
          </div>
        </dl>
        <p className="note">
          The range comes from the uncertain share of tokens in total AI cost ({pct(inputs.tokenShareOfTCA.low)}–
          {pct(inputs.tokenShareOfTCA.high)}). Measure your real costs to narrow it.
        </p>
      </section>

      <section className="panel">
        <CostLadder
          currency={c}
          steps={[
            { label: 'Tokens per task', value: r.tokenCostPerTask, note: `${r.totalCalls} model calls (${r.bigT})` },
            { label: 'Total AI cost per task', value: r.tcaPerTask.value, note: 'tokens plus platform, tools and people' },
            { label: 'Per successful outcome', value: r.costPerOutcome.value, note: `failed attempts spread over the ${pct(inputs.successRate)} that succeed` },
            { label: 'Per task incl. human redo', value: r.blendedCostPerTask.value, note: 'what each task really costs you' },
          ]}
          baseline={{ label: 'Human baseline', value: r.humanCostPerTask, note: 'doing it by hand today' }}
        />
        <details className="why">
          <summary>Why? How these numbers are calculated</summary>
          <ul>
            <li><strong>Tokens per task</strong> = calls × (input × input price + cache read × cached price + cache write × cache-write price + (output + reasoning) × output price) ÷ 1,000,000 × exchange rate.</li>
            <li><strong>Cache hit rate</strong> = cache read ÷ all input tokens. <strong>Cache cost efficiency</strong> = 1 − prompt cost ÷ the same input tokens at the normal input price. 0% is break-even; below 0% the cache costs more than it saves (Tokenomics Foundation Prompt Cache Explainer, 2026, provisional).</li>
            <li><strong>Total AI cost per task</strong> = tokens ÷ token share of total AI cost.</li>
            <li><strong>Per successful outcome</strong> = total AI cost per task ÷ success rate.</li>
            <li><strong>Per task incl. human redo</strong> = total AI cost + (1 − success rate) × human cost.</li>
            <li><strong>Monthly saving</strong> = tasks × (human cost − cost incl. human redo). <strong>Payback</strong> = setup cost ÷ monthly saving.</li>
          </ul>
          <p>Full method: <a href="https://github.com/duksh/ficecal/blob/develop/docs/model-spec.md#4-ai-economics--aitokencostts-aifocustokensts">model specification §4</a>.</p>
        </details>
      </section>

      <BigTPanel inputs={inputs} r={r} onDemand={onDemand} />

      <CarbonPanel
        value={inputs.carbon}
        onChange={onCarbon}
        callsPerTask={r.totalCalls}
        tasksPerMonth={inputs.tasksPerMonth}
        successRate={inputs.successRate}
        useCaseName={inputs.useCaseName}
      />

      <section className="panel" aria-labelledby="next-title">
        <h2 id="next-title">What to do next</h2>
        <ol className="actions">
          {r.actions.map((a) => (
            <li key={a.id}>
              <p className="action-title">
                {a.title}
                {a.deltaPerTask !== undefined && (
                  <span className={a.deltaPerTask <= 0 ? 'delta' : 'delta delta-up'}>
                    {' '}{a.deltaPerTask <= 0 ? 'saves' : 'adds'} {money(Math.abs(a.deltaPerTask), c)} per task ({money(Math.abs(a.deltaPerTask * inputs.tasksPerMonth), c)} a month)
                  </span>
                )}
              </p>
              <p className="action-why">{a.why}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel aapgf" aria-labelledby="aapgf-title">
        <h2 id="aapgf-title">Framework coverage (AAPGF)</h2>
        <p>
          This check covers <strong>Layer 3</strong> (AI FinOps: unit cost per task and outcome), <strong>Layer 4</strong> (carbon per task and
          outcome) and touches <strong>Layer 1</strong> (human-in-the-loop for failed tasks). Workforce-adjusted ROI is on the Investment Case screen.
        </p>
        <p>
          Evidence labels: <EvidenceChip level="user" /> <EvidenceChip level="assumed" /> <EvidenceChip level="practitioner" /> <EvidenceChip level="cited" />
        </p>
        <SaveScenario inputs={inputs} />
      </section>
    </>
  );
}

function SaveScenario({ inputs }: { inputs: UseCaseInputs }) {
  const [status, setStatus] = useState('');
  async function save() {
    const sealed = await sealScenario({
      schemaVersion: SCENARIO_SCHEMA_VERSION,
      engineVersion: ENGINE_VERSION,
      title: `AI Use-Case Check: ${inputs.useCaseName}`,
      createdAt: new Date().toISOString(),
      currency: inputs.currency,
      fx: { [`USD->${inputs.currency}`]: { rate: inputs.fxRate, asOf: new Date().toISOString().slice(0, 10), source: 'user input' } },
      inputs: { screen: 'ai-use-case-check', ...inputs },
    });
    const blob = new Blob([JSON.stringify(sealed, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ficecal-scenario-${sealed.hash!.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setStatus(`Saved. Fingerprint ${sealed.hash!.slice(0, 12)}…`);
  }
  return (
    <p>
      <button type="button" onClick={save}>Save scenario file</button>{' '}
      <span role="status">{status}</span>
      <br />
      <span className="note">A sealed JSON file with your inputs, the engine version and a SHA-256 fingerprint, so any result can be reproduced exactly later.</span>
    </p>
  );
}
