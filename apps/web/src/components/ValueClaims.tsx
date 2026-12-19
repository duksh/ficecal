import { useId } from 'react';
import { BOOK_DESTINATIONS, OUTCOME_CATEGORIES, summariseClaims, type BookDestination, type Provenance, type ValueClaimInput } from '@ficecal/engine';
import { NumberField } from './NumberField';
import { BLANK_CLAIM } from '../lib/valueClaims';

interface Props {
  claims: ValueClaimInput[];
  currency: string;
  onChange: (claims: ValueClaimInput[]) => void;
}

const fmt = (x: number, c: string) => `${c} ${Math.round(x).toLocaleString('en-GB')}`;

/** Observe → Net → Convert → Book (Tokenomics Foundation, provisional). */
export function ValueClaims({ claims, currency, onChange }: Props) {
  let summary: ReturnType<typeof summariseClaims> | null = null;
  let error = '';
  try {
    summary = summariseClaims(claims);
  } catch (e) {
    error = e instanceof Error ? e.message : 'A claim could not be calculated.';
  }
  const setClaim = (k: number, c: ValueClaimInput) => onChange(claims.map((x, i) => (i === k ? c : x)));

  return (
    <section className="panel" aria-labelledby="vc-title">
      <h2 id="vc-title">4. Value claims: what can Finance book?</h2>
      <p>
        A saving only counts on the books when it lands on a ledger line. Each claim goes through four steps: <strong>Observe</strong> what changed,
        <strong> Net</strong> out failures and extra work, <strong>Convert</strong> it to money, and <strong>Book</strong> it to a named line.
        Amounts are {currency} a year.
      </p>
      {error && <p className="panel error" role="alert">{error}</p>}
      {summary && (
        <>
          <dl className="kpis">
            <div><dt>Reported value</dt><dd>{fmt(summary.reported, currency)}</dd></div>
            <div><dt>Bookable value</dt><dd>{fmt(summary.booked, currency)}</dd></div>
            <div><dt>Share that can be booked</dt><dd>{summary.realisation === null ? 'n/a' : `${Math.round(summary.realisation * 100)}%`}</dd></div>
          </dl>
          <table className="data">
            <caption>Claims</caption>
            <thead><tr><th scope="col">Claim</th><th scope="col">Net value</th><th scope="col">Status</th><th scope="col">Why</th></tr></thead>
            <tbody>
              {summary.claims.map((c, k) => (
                <tr key={k}>
                  <th scope="row">{c.name}<span className="hint claim-meta">{c.category.name} · {BOOK_DESTINATIONS.find((d) => d.id === c.destination)?.name}</span></th>
                  <td>{fmt(c.value, currency)}</td>
                  <td><span className={`status ${c.status === 'Booked' ? 's-good' : 's-warn'}`}>{c.status}</span></td>
                  <td>{c.reasons.length ? c.reasons.join(' ') : 'Measured, netted, attested and booked to a named line.'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {claims.map((c, k) => (
        <ClaimEditor key={k} claim={c} currency={currency} onChange={(x) => setClaim(k, x)} onRemove={() => onChange(claims.filter((_, i) => i !== k))} />
      ))}
      <p><button type="button" onClick={() => onChange([...claims, { ...BLANK_CLAIM }])}>Add a value claim</button></p>
      <details className="why">
        <summary>Why? How claims are classified</summary>
        <ul>
          <li><strong>Net</strong> = change per unit × volume − change lost on outputs that missed the Quality Floor − extra work the AI created − harm from misses.</li>
          <li><strong>Value</strong> = net × conversion rate (money per unit). Each conversion step that rests on an estimate adds doubt.</li>
          <li>
            A claim is <strong>Booked</strong> only if it names a ledger line, the change is measured or sampled, a Quality Floor is stated, fewer than
            3 conversion steps are estimates, Finance has attested it (name and date), and its value is positive. Otherwise it is <strong>Reported</strong>.
          </li>
          <li>Do not enter the same outcome twice under different categories: claims about one outcome are alternative views, not additions.</li>
        </ul>
        <p>
          Source: Tokenomics Foundation, <em>Classifying and Measuring Realized Value from AI</em> (Release Candidate 3, 2026) and the VEST Schema
          v0.3 (Reported vs Booked, attestation), both provisional. The Foundation sets no fixed threshold; the rule above is FiceCal's reading.
          The example claims are illustrative.
        </p>
      </details>
    </section>
  );
}

function ClaimEditor({ claim: c, currency, onChange, onRemove }: { claim: ValueClaimInput; currency: string; onChange: (c: ValueClaimInput) => void; onRemove: () => void }) {
  const id = useId();
  const set = <K extends keyof ValueClaimInput>(k: K, v: ValueClaimInput[K]) => onChange({ ...c, [k]: v });
  const text = (k: 'name' | 'unit' | 'qualityFloor' | 'attestor' | 'attestedOn', label: string, hint?: string, type = 'text') => (
    <div className="field">
      <label htmlFor={`${id}-${k}`}>{label}</label>
      <input id={`${id}-${k}`} type={type} value={c[k]} onChange={(e) => set(k, e.target.value)} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
  return (
    <details className="expert claim-editor">
      <summary>Edit: {c.name || 'claim'}</summary>
      {text('name', 'Claim name')}
      <div className="field">
        <label htmlFor={`${id}-cat`}>Outcome category</label>
        <select id={`${id}-cat`} value={c.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
          {(['Dollar', 'Labor', 'Intangible'] as const).map((g) => (
            <optgroup key={g} label={g}>
              {OUTCOME_CATEGORIES.filter((x) => x.group === g).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.measure})</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <h3>Observe</h3>
      {text('unit', 'Unit of the change', 'For example minutes, tickets, incidents, or a currency.')}
      <NumberField label={`Change per unit of work (${c.unit})`} value={c.grossChangePerUnit} onChange={(v) => set('grossChangePerUnit', v)} hint="Baseline minus what you observe now, for one unit of work." />
      <NumberField label="Units of work in a year" value={c.volume} min={0} onChange={(v) => set('volume', v)} />
      <div className="field">
        <label htmlFor={`${id}-prov`}>How do you know?</label>
        <select id={`${id}-prov`} value={c.provenance} onChange={(e) => set('provenance', e.target.value as Provenance)}>
          <option value="measured">Measured</option>
          <option value="sampled">Sampled</option>
          <option value="estimated">Estimated</option>
        </select>
      </div>
      {text('qualityFloor', 'Quality Floor', 'What an output must meet to count, e.g. "no rollback for 14 days".')}
      <h3>Net (whole year, in {c.unit})</h3>
      <NumberField label="Lost on outputs that missed the floor" value={c.missedFloor} min={0} onChange={(v) => set('missedFloor', v)} />
      <NumberField label="Extra work the AI created" value={c.costCreated} min={0} onChange={(v) => set('costCreated', v)} hint="Checking, triage, prompt writing." />
      <NumberField label="Harm from misses" value={c.harmFromMisses} min={0} onChange={(v) => set('harmFromMisses', v)} />
      <h3>Convert</h3>
      <NumberField label={`${currency} per ${c.unit}`} value={c.conversionRate} min={0} onChange={(v) => set('conversionRate', v)} hint="1 if the unit is already money." />
      <NumberField label="Conversion steps" value={c.conversionHops} min={0} step={1} onChange={(v) => set('conversionHops', Math.round(v))} hint="For example minutes → hours → money = 2 steps." />
      <NumberField label="Steps that rest on an estimate" value={c.estimatedHops} min={0} step={1} onChange={(v) => set('estimatedHops', Math.round(v))} />
      <h3>Book</h3>
      <div className="field">
        <label htmlFor={`${id}-dest`}>Where the money lands</label>
        <select id={`${id}-dest`} value={c.destination} onChange={(e) => set('destination', e.target.value as BookDestination)}>
          {BOOK_DESTINATIONS.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.ledger})</option>)}
        </select>
      </div>
      {text('attestor', 'Attested by (Finance)')}
      {text('attestedOn', 'Attested on', undefined, 'date')}
      <p><button type="button" onClick={onRemove}>Remove this claim</button></p>
    </details>
  );
}
