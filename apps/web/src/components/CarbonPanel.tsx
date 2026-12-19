import { useId, useMemo } from 'react';
import { EvidenceChip } from './EvidenceChip';
import { NumberField } from './NumberField';
import {
  CarbonInputError,
  DEFAULT_CARBON,
  REFERENCE_WH_PER_PROMPT,
  REGION_DATA,
  REGIONS,
  evaluateCarbon,
  findRegion,
  mass,
  type CarbonInputs,
  type CarbonResult,
} from '../lib/carbon';
import { pct } from '../lib/format';

interface Props {
  value: CarbonInputs | undefined;
  onChange: (c: CarbonInputs) => void;
  callsPerTask: number;
  tasksPerMonth: number;
  successRate: number;
  useCaseName: string;
}

/** Carbon per task, per successful outcome and per month, with a region comparison (AAPGF Layer 4). */
export function CarbonPanel({ value, onChange, callsPerTask, tasksPerMonth, successRate, useCaseName }: Props) {
  const c = value ?? DEFAULT_CARBON;
  const set = <K extends keyof CarbonInputs>(k: K, v: CarbonInputs[K]) => onChange({ ...c, [k]: v });
  const regionId = useId();
  const methodId = useId();
  const sourceId = useId();

  const outcome = useMemo((): { r?: CarbonResult | null; error?: string } => {
    try {
      return { r: evaluateCarbon(c, tasksPerMonth, successRate) };
    } catch (e) {
      return { error: e instanceof CarbonInputError ? e.message : 'Carbon could not be calculated.' };
    }
  }, [c, tasksPerMonth, successRate]);

  const useReference = () =>
    onChange({
      ...c,
      energyWhPerTask: Math.round(callsPerTask * REFERENCE_WH_PER_PROMPT.value * 1000) / 1000,
      energySource: `${callsPerTask} calls × ${REFERENCE_WH_PER_PROMPT.value} Wh — ${REFERENCE_WH_PER_PROMPT.source}`,
      // The reference figure already includes data-centre overhead.
      pue: 1,
    });

  const region = findRegion(c.region);
  const task = useCaseName.toLowerCase() || 'task';

  return (
    <section className="panel carbon" aria-labelledby="carbon-title">
      <h2 id="carbon-title">Carbon per task</h2>
      <p className="note">
        How much CO₂ the AI part of each task adds. Providers do not publish energy per token consistently, so FiceCal never guesses it for you:
        enter a figure with its source, or start from the published reference point below.
      </p>

      <div className="carbon-grid">
        <div className="carbon-inputs">
          <NumberField
            label="Energy per task"
            unit="Wh"
            value={c.energyWhPerTask ?? NaN}
            min={0}
            evidence={c.energySource.startsWith(`${callsPerTask} calls ×`) ? 'practitioner' : 'user'}
            onChange={(v) => set('energyWhPerTask', Number.isNaN(v) ? null : v)}
            hint={`All ${callsPerTask} model calls together. 1 Wh = a 10 W LED bulb for 6 minutes.`}
          />
          <p>
            <button type="button" onClick={useReference}>
              Use reference point: {callsPerTask} × {REFERENCE_WH_PER_PROMPT.value} Wh
            </button>
          </p>
          <p className="hint">
            Google measured a median text prompt at {REFERENCE_WH_PER_PROMPT.value} Wh, including data-centre overhead (
            <a href={REFERENCE_WH_PER_PROMPT.url}>Elsworth et al., 2025</a>). Agent calls with long contexts or heavy reasoning can use several times
            more, so treat this as a floor and replace it with your provider's figure when you have one.
          </p>
          <div className="field">
            <label htmlFor={sourceId}>Source of the energy figure</label>
            <input id={sourceId} type="text" value={c.energySource} onChange={(e) => set('energySource', e.target.value)}
              placeholder="e.g. provider sustainability report, 2026" />
          </div>
          <div className="field">
            <label htmlFor={regionId}>
              Cloud region <EvidenceChip level="practitioner" />
            </label>
            <select id={regionId} value={c.region} onChange={(e) => set('region', e.target.value)}>
              {REGIONS.map((r) => (
                <option key={r.region} value={r.region}>
                  {r.region} ({r.location})
                </option>
              ))}
            </select>
            <p className="hint">
              Grid {Math.round(region.gridIntensity_gPerKWh)} g CO₂e per kWh
              {region.cfe !== undefined && <>, {pct(region.cfe)} carbon-free energy</>}. Google Cloud {REGION_DATA.year} data, retrieved {REGION_DATA.retrieved}.
              Google has no Mauritius region; the nearest is africa-south1 (Johannesburg).
            </p>
          </div>
          <fieldset className="field">
            <legend id={methodId}>Counting method</legend>
            <label className="radio">
              <input type="radio" name={methodId} checked={c.method === 'location'} onChange={() => set('method', 'location')} />
              Location-based: the local grid average (conservative, the default)
            </label>
            <label className="radio">
              <input type="radio" name={methodId} checked={c.method === 'cfe'} onChange={() => set('method', 'cfe')} />
              Carbon-free energy adjusted: an estimate of Google's clean-energy matching
            </label>
          </fieldset>
          <NumberField label="Data-centre overhead (PUE)" value={c.pue} min={1} step={0.01} evidence="assumed" onChange={(v) => set('pue', v)}
            hint="Total facility energy ÷ IT energy. Hyperscale clouds are about 1.1. Use 1 if your energy figure already includes overhead." />
        </div>

        <div className="carbon-results" aria-live="polite">
          {outcome.error && (
            <p className="panel error" role="alert">
              {outcome.error}
            </p>
          )}
          {outcome.r === null && (
            <p className="carbon-empty">
              Enter the energy per task, or use the reference point, to see the carbon of each {task}.
            </p>
          )}
          {outcome.r && <CarbonResults r={outcome.r} chosen={c.region} successRate={successRate} task={task} />}
        </div>
      </div>
    </section>
  );
}

function CarbonResults({ r, chosen, successRate, task }: { r: CarbonResult; chosen: string; successRate: number; task: string }) {
  const top = r.regions.slice(0, 5);
  const shown = top.some((x) => x.region === chosen) ? top : [...top, r.regions.find((x) => x.region === chosen)!];
  const max = Math.max(...shown.map((x) => x.gPerTask)) || 1;
  return (
    <>
      <dl className="kpis">
        <div>
          <dt>Per task</dt>
          <dd>{mass(r.gPerTask)}</dd>
        </div>
        <div>
          <dt>Per successful {task}</dt>
          <dd>{mass(r.gPerOutcome)}</dd>
        </div>
        <div>
          <dt>Per month</dt>
          <dd>{mass(r.kgPerMonth * 1000)}</dd>
        </div>
      </dl>
      {r.best.region !== chosen && r.best.cut > 0.005 && (
        <p className="carbon-tip">
          Running in <strong>{r.best.region}</strong> ({r.best.location}) would cut this by <strong>{pct(r.best.cut)}</strong>. Check latency, data
          residency and price before moving.
        </p>
      )}
      <figure className="barlist" aria-labelledby="carbon-regions">
        <figcaption id="carbon-regions">Same workload in the lowest-carbon regions{shown.length > top.length ? ' and yours' : ''}</figcaption>
        <ul>
          {shown.map((x) => (
            <li key={x.region} className={x.region === chosen ? 'chosen' : undefined}>
              <span className="bl-label">
                {x.region} <span className="range">{x.location}</span>
                {x.region === chosen && <span className="range"> (yours)</span>}
              </span>
              <span className="bl-bar" aria-hidden="true">
                <span style={{ width: `${Math.max(1, (x.gPerTask / max) * 100)}%` }} />
              </span>
              <span className="bl-value">{mass(x.gPerTask)}</span>
            </li>
          ))}
        </ul>
      </figure>
      <details className="why">
        <summary>Why? How carbon is calculated</summary>
        <ul>
          <li><strong>Per task</strong> = energy (kWh) × PUE × grid intensity (g per kWh){r.method === 'cfe' ? ' × (1 − carbon-free energy share)' : ''}.</li>
          <li><strong>Per successful outcome</strong> = per task ÷ success rate ({pct(successRate)}): failed attempts used energy too.</li>
          <li><strong>Per month</strong> = per task × tasks per month.</li>
          <li>Not counted yet: embodied carbon of the hardware, and the human redo of failed tasks. Both are open questions in the model specification §6.</li>
        </ul>
        <p>Full method: <a href="https://github.com/duksh/ficecal/blob/develop/docs/model-spec.md#6-carbon--carboncarbonts">model specification §6</a>.</p>
      </details>
    </>
  );
}
