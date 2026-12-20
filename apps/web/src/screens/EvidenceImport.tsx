import { useMemo, useState } from 'react';
import { analyseVest, sealScenario, ENGINE_VERSION, SCENARIO_SCHEMA_VERSION, VEST_VERSION, type VestReport, type VestTables } from '@ficecal/engine';
import { evidenceInputs } from '../lib/board';
import { readText } from '../lib/readText';
import { SAMPLE_FILES, TABLE_NAMES, emptyTables, readVestCsv, type VestTableId } from '../lib/vest';
import { money, pct } from '../lib/format';

interface Loaded {
  name: string;
  table: VestTableId;
  rows: number;
  sample: boolean;
}

function readAll(files: { name: string; text: string }[], sample: boolean) {
  const tables = emptyTables();
  const loaded: Loaded[] = [];
  const errors: string[] = [];
  for (const f of files) {
    try {
      const t = readVestCsv(f.text);
      (tables[t.table] as unknown[]).push(...t.rows);
      loaded.push({ name: f.name, table: t.table, rows: t.rows.length, sample });
    } catch (e) {
      errors.push(`${f.name}: ${e instanceof Error ? e.message : 'could not be read'}`);
    }
  }
  return { tables, loaded, errors };
}

const sample = readAll(SAMPLE_FILES, true);
const ORDER: VestTableId[] = ['cost', 'telemetry', 'tasks', 'outcomes', 'values'];
const ratio = (x: number | null) => (x === null ? 'n/a' : pct(x));

/** Layer 3 to Layer 5 evidence: VEST tables joined to cost, from token to booked value. */
export function EvidenceImport() {
  const [tables, setTables] = useState<VestTables>(sample.tables);
  const [loaded, setLoaded] = useState<Loaded[]>(sample.loaded);
  const [errors, setErrors] = useState<string[]>([]);

  const result = useMemo<{ report?: VestReport; error?: string }>(() => {
    try {
      return { report: analyseVest(tables) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'The tables could not be joined.' };
    }
  }, [tables]);

  async function load(files: File[]) {
    const read = readAll(await Promise.all(files.map(async (f) => ({ name: f.name, text: await readText(f) }))), false);
    setErrors(read.errors);
    if (!read.loaded.length) return;
    // Your own files replace the sample; more files of one table are added together.
    const mine = loaded.some((l) => l.sample) ? emptyTables() : tables;
    const next = { ...mine };
    for (const id of ORDER) next[id] = [...mine[id], ...read.tables[id]] as never;
    setTables(next);
    setLoaded([...loaded.filter((l) => !l.sample), ...read.loaded]);
  }

  function reset() {
    setTables(sample.tables);
    setLoaded(sample.loaded);
    setErrors([]);
  }

  const r = result.report;
  const usingSample = loaded.some((l) => l.sample);
  const m = (v: number) => money(v, r?.currency ?? '');

  return (
    <section aria-labelledby="ev-title" className="screen">
      <header className="screen-head">
        <h1 id="ev-title">Evidence import</h1>
        <p>
          Follow an AI workload from the bill to value Finance can book. Load the five tables of the Tokenomics Foundation&apos;s VEST schema (version{' '}
          {VEST_VERSION}): cost, telemetry, tasks, outcomes and value claims. FiceCal shares the cost out to each task, counts what qualified, and checks
          every value claim. <strong>The files are read inside your browser and are never uploaded.</strong>
        </p>
        <p className="note">
          <strong>Provisional.</strong> VEST 0.3 is an early draft and its columns may change. FiceCal reads the columns listed under &ldquo;Why?&rdquo;
          below and ignores the rest.
        </p>
      </header>

      <div className="panel">
        <h2>1. Load the tables</h2>
        <p>
          Choose one CSV per table, or several for one table. A FOCUS 1.5 Cost and Usage export works as the cost table. {usingSample && (
            <>Until you load your own, a made-up support assistant for January 2026 is shown.</>
          )}
        </p>
        <p className="dz-actions">
          <input id="ev-file" className="visually-hidden" type="file" accept=".csv,text/csv" multiple
            onChange={(e) => {
              const fs = [...(e.target.files ?? [])];
              if (fs.length) void load(fs);
              e.target.value = '';
            }} />
          <label className="button-like" htmlFor="ev-file">Choose VEST CSV files</label>{' '}
          {!usingSample && <button type="button" onClick={reset}>Show the sample again</button>}
        </p>
        <table className="data">
          <caption>Tables loaded</caption>
          <thead><tr><th scope="col">Table</th><th scope="col">Files</th><th scope="col">Rows</th></tr></thead>
          <tbody>
            {ORDER.map((id) => {
              const fs = loaded.filter((l) => l.table === id);
              return (
                <tr key={id}>
                  <th scope="row">{TABLE_NAMES[id]}</th>
                  <td>{fs.length ? fs.map((f) => f.name).join(', ') : 'none yet'}</td>
                  <td>{tables[id].length}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {errors.length > 0 && (
          <ul className="panel error" role="alert">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
      </div>

      {result.error && <p className="panel error" role="alert">{result.error}</p>}

      {r && (
        <>
          <section className="panel" aria-labelledby="ev-cost">
            <h2 id="ev-cost">2. Where the cost went</h2>
            <p>
              Of <strong>{m(r.totalCost)}</strong> on the bill, <strong>{m(r.totalCost - r.unallocatedCost)}</strong> was shared out to workloads by
              activity weight.{' '}
              {r.unallocatedCost > 0 && <>No telemetry covers the other <strong>{m(r.unallocatedCost)}</strong>, so no workload carries it yet.</>}
            </p>
            {r.notes.length > 0 && (
              <ul className="note">
                {r.notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            )}
          </section>

          {r.workloads.map((w) => (
            <section className="panel" key={w.workloadId} aria-labelledby={`ev-w-${w.workloadId}`}>
              <h2 id={`ev-w-${w.workloadId}`}>3. Workload {w.workloadId}</h2>
              <dl className="kpis">
                <div><dt>Cost</dt><dd>{m(w.cost)}</dd></div>
                <div><dt>Cost per qualified outcome</dt><dd>{w.cpqo === null ? 'n/a' : m(w.cpqo)}</dd></div>
                <div><dt>Scrap rate</dt><dd>{ratio(w.scrapRate)}</dd></div>
                <div><dt>Task yield</dt><dd>{ratio(w.taskYield)}</dd></div>
                <div><dt>Outcomes that held</dt><dd>{ratio(w.outcomeSurvival)}</dd></div>
              </dl>
              <p>
                {w.qualifiedOutcomes.toLocaleString('en-GB')} qualified {w.outcomeUnit ?? 'outcomes'} from{' '}
                {w.attemptedOutcomes.toLocaleString('en-GB')} attempted. Scrap is {m(w.unlinkedCost)} of work tied to no task plus{' '}
                {m(w.failedTaskCost)} on tasks that missed their quality bar.
                {w.pendingOutcomes > 0 && <> {w.pendingOutcomes} outcome(s) are still Pending, so their value cannot be realised yet.</>}
              </p>
              {w.lenses.length > 0 && (
                <table className="data">
                  <caption>Value by stakeholder (each role is its own view: do not add them up)</caption>
                  <thead><tr><th scope="col">Role</th><th scope="col">Booked</th><th scope="col">Reported</th><th scope="col">Return on cost</th></tr></thead>
                  <tbody>
                    {w.lenses.map((l) => {
                      const amt = (v: number) => (l.unit === r.currency ? m(v) : `${v.toLocaleString('en-GB')} ${l.unit}`);
                      const roi = l.roiBooked ?? l.roiReported;
                      return (
                        <tr key={`${l.role}-${l.unit}`}>
                          <th scope="row">{l.role}</th>
                          <td>{amt(l.booked)}</td>
                          <td>{amt(l.reported)}</td>
                          <td>{roi === null ? 'n/a' : `${pct(roi)}${l.roiBooked === null ? ' (reported only)' : ''}`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {w.valueRealisation !== null && <p>Value realised against plan: <strong>{pct(w.valueRealisation)}</strong>.</p>}
            </section>
          ))}

          {r.claims.length > 0 && (
            <section className="panel" aria-labelledby="ev-claims">
              <h2 id="ev-claims">4. Can Finance book each claim?</h2>
              <table className="data">
                <caption>Value claims</caption>
                <thead><tr><th scope="col">Claim</th><th scope="col">Realised value</th><th scope="col">Status</th><th scope="col">Why</th></tr></thead>
                <tbody>
                  {r.claims.map((c) => {
                    const v = c.claim;
                    return (
                      <tr key={`${v.WorkloadId}-${v.OutcomeId}-${v.ValueClaimId}`}>
                        <th scope="row">{v.ValueClaimId}<span className="hint claim-meta">{v.StakeholderRoleName} · {v.ValueCategoryName}</span></th>
                        <td>{v.RealizedValue === null ? 'not yet' : v.ValueUnit === r.currency ? m(v.RealizedValue) : `${v.RealizedValue.toLocaleString('en-GB')} ${v.ValueUnit}`}</td>
                        <td><span className={`status ${c.status === 'Booked' ? 's-good' : 's-warn'}`}>{c.status}</span></td>
                        <td>
                          {c.issues.length
                            ? c.issues.join(' ')
                            : c.status === 'Booked'
                              ? `Attested by ${v.AttestorRoleName} and booked to ${v.ValueDestination}.`
                              : 'Reported as claimed.'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
          <section className="panel" aria-labelledby="ev-save">
            <h2 id="ev-save">5. Take it to the board</h2>
            <p>
              Save a sealed evidence file and add it in the Board pack. The pack then shows what each workload costs per qualified outcome, and
              which value claims hold as Booked. The fingerprint shows the tables were not changed after saving.
            </p>
            <SaveEvidence tables={tables} report={r} />
          </section>
        </>
      )}

      <details className="why panel">
        <summary>Why? How the tables are joined and checked</summary>
        <ul>
          <li><strong>Cost to telemetry:</strong> each cost row is shared by ActivityWeight across the telemetry in the same scope (provider, billing account, and the sub-account, resource, service and model the cost row names) whose period lies inside the charge period.</li>
          <li><strong>Telemetry to task to outcome to value:</strong> joined on WorkloadId with TaskId, then OutcomeId. Outcome amendments (entry 2 and later) are added to the original.</li>
          <li><strong>Cost per qualified outcome</strong> = workload cost, including UNLINKED and failed tasks, ÷ qualified outcomes. <strong>Scrap rate</strong> = (UNLINKED + failed-task cost) ÷ workload cost.</li>
          <li>A claim stays <strong>Booked</strong> only with a destination, an attestor, their role (not the claimant&apos;s), the attestation date, an outcome cut-off, a realised value, and a Settled outcome. Otherwise it counts as Reported.</li>
          <li>Realised value should equal net outcome recorded by the cut-off × the conversion multiplier. A gap larger than 0.5% is flagged.</li>
          <li>Columns read. CostAndUsage: ServiceProviderName, BillingAccountId, SubAccountId, ServiceName, ResourceId, ModelId (or SkuPriceDetails), ChargePeriodStart/End, ChargeCategory, BillingCurrency, EffectiveCost. Telemetry: TaskId, OutcomeId, WorkloadId, the scope columns, TelemetryPeriodStart/End, ActivityWeight. Task: TaskId, OutcomeId, WorkloadId, TaskType, TaskQualityBarMet, AttemptedTaskCount, QualifiedTaskCount. Outcome: OutcomeId, WorkloadId, OutcomeEntryNumber, OutcomeRecordedDateTime, OutcomeStatus, OutcomeType, OutcomeQualityBarMet, AttemptedOutcomeCount, QualifiedOutcomeCount, OutcomeUnit, NetOutcomeQuantity. Value: the identifiers, StakeholderRoleName, ValueCategoryName, ConversionMultiplier, ValueUnit, ValueStatus, ValueDestination, AttestorId, AttestorRoleName, AttestedDateTime, EvidenceSystemName, EvidenceId, OutcomeCutoffDateTime, RealizedValue, PlannedValue.</li>
        </ul>
        <p className="hint">
          Source: Tokenomics Foundation, VEST Schema v0.3 (10 Dec 2026, early draft), tokeneconomics.com/projects/vest/schema. FiceCal&apos;s own choices,
          which the schema leaves open: telemetry must sit inside the charge period, and cost with no telemetry is shown apart rather than spread.
        </p>
      </details>
    </section>
  );
}

function SaveEvidence({ tables, report }: { tables: VestTables; report: VestReport }) {
  const [status, setStatus] = useState('');
  async function save() {
    const sealed = await sealScenario({
      schemaVersion: SCENARIO_SCHEMA_VERSION,
      engineVersion: ENGINE_VERSION,
      title: `Evidence (VEST ${VEST_VERSION}): ${report.workloads.map((w) => w.workloadId).join(', ') || 'no workload'}`,
      createdAt: new Date().toISOString(),
      currency: report.currency,
      inputs: evidenceInputs(tables),
    });
    const blob = new Blob([JSON.stringify(sealed, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ficecal-evidence-${sealed.hash!.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setStatus(`Saved. Fingerprint ${sealed.hash!.slice(0, 12)}…`);
  }
  return (
    <p>
      <button type="button" onClick={save}>Save evidence file</button> <span role="status">{status}</span>
    </p>
  );
}
