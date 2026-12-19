import { useState } from 'react';
import {
  effectiveStatus, severityOf, suggestedConditions, summariseConformance,
  type ConformanceReport, type EffectiveStatus, type RuleResult,
} from '@ficecal/focus';

/** "IncludesSplitCostAllocation" → "Split cost allocation". */
export const conditionLabel = (id: string) => {
  const words = id.replace(/^Includes/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const n = (x: number) => x.toLocaleString('en-GB');

const SEGMENTS: { key: string; label: string; tone: string; pick: (s: ReturnType<typeof summariseConformance>) => number }[] = [
  { key: 'pass', label: 'Passed', tone: 'good', pick: (s) => s.passed },
  { key: 'error', label: 'MUST rules broken', tone: 'bad', pick: (s) => s.errors },
  { key: 'warning', label: 'SHOULD rules broken', tone: 'warn', pick: (s) => s.warnings },
  { key: 'na', label: 'Not applicable to your billing', tone: 'none', pick: (s) => s.notApplicable },
  { key: 'judge', label: 'Need a person to judge', tone: 'info', pick: (s) => s.dynamic },
  { key: 'skip', label: 'Could not run here', tone: 'skip', pick: (s) => s.missingColumn + s.notChecked },
  { key: 'may', label: 'MAY rules (nothing to break)', tone: 'may', pick: (s) => s.may },
];

/**
 * Results against the official FOCUS requirements model. The reader says which
 * features their billing includes; rules for features they do not have drop out.
 */
export function OfficialRules({ id, title, report }: { id: string; title: string; report: ConformanceReport }) {
  const [state, setState] = useState(() => ({ report, declared: new Set(suggestedConditions(report)) }));
  // A new file starts again from what that file suggests.
  const declared = state.report === report ? state.declared : new Set(suggestedConditions(report));
  if (state.report !== report) setState({ report, declared });
  const toggle = (c: string) =>
    setState(() => {
      const next = new Set(declared);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return { report, declared: next };
    });

  const s = summariseConformance(report, declared);
  const by = (st: EffectiveStatus) => report.results.filter((r) => effectiveStatus(r, declared) === st);
  const broken = by('fail').sort((a, b) => (severityOf(a.keyword) === 'error' ? 0 : 1) - (severityOf(b.keyword) === 'error' ? 0 : 1) || b.violations - a.violations);
  const judge = by('dynamic');
  const skipped = [...by('missing-column'), ...by('not-checked')];
  const verdict =
    s.errors > 0
      ? `${n(s.errors)} MUST rule${s.errors === 1 ? '' : 's'} broken`
      : s.warnings > 0
        ? `Every MUST rule FiceCal could run holds; ${n(s.warnings)} SHOULD rule${s.warnings === 1 ? '' : 's'} broken`
        : 'Every rule FiceCal could run holds';

  return (
    <section className="panel official" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p>
        The FinOps Foundation publishes FOCUS {report.modelVersion} as a list of machine-readable rules: the same rules its own validator runs.
        FiceCal ran the <strong>{n(report.results.length)}</strong> rules for this dataset on all {n(report.rows)} rows, inside your browser.
      </p>
      <p className={`or-verdict or-${s.errors > 0 ? 'bad' : s.warnings > 0 ? 'warn' : 'good'}-text`}>{verdict}.</p>

      <div className="or-bar" role="img" aria-label={SEGMENTS.map((g) => `${g.label}: ${g.pick(s)}`).join(', ')}>
        {SEGMENTS.map((g) => {
          const v = g.pick(s);
          return v > 0 ? <span key={g.key} className={`or-seg or-${g.tone}`} style={{ flexGrow: v }} title={`${g.label}: ${v}`} /> : null;
        })}
      </div>
      <ul className="or-legend">
        {SEGMENTS.map((g) => (
          <li key={g.key}><span className={`or-swatch or-${g.tone}`} aria-hidden="true" /> {g.label}: <strong>{n(g.pick(s))}</strong></li>
        ))}
      </ul>

      <fieldset className="controls or-conditions">
        <legend>Which of these does your billing include?</legend>
        <p className="hint">
          Many rules only apply when a provider offers a feature, for example regions or commitment discounts. FiceCal ticks the ones your file
          shows signs of. Tick or untick to match your provider; the results update at once.
        </p>
        <div className="or-grid">
          {report.conditions.map((c) => (
            <label key={c.id} className="check" title={c.description}>
              <input type="checkbox" checked={declared.has(c.id)} disabled={c.implied} onChange={() => toggle(c.id)} />
              <span>
                {conditionLabel(c.id)}
                <span className="hint">
                  {c.implied
                    ? ' (always, for this dataset)'
                    : c.evidence.length > 0
                      ? ` (file has ${c.evidence.slice(0, 2).join(', ')}${c.evidence.length > 2 ? '…' : ''})`
                      : ''}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {broken.length > 0 && (
        <table className="data compact">
          <caption>Rules your file breaks</caption>
          <thead><tr><th scope="col">Rule</th><th scope="col">Level</th><th scope="col">Rows</th><th scope="col">Examples (row: value)</th></tr></thead>
          <tbody>{broken.map((r) => <BrokenRow key={r.id} r={r} />)}</tbody>
        </table>
      )}

      {judge.length > 0 && (
        <details className="why">
          <summary>{n(judge.length)} rule{judge.length === 1 ? ' needs' : 's need'} a person to judge</summary>
          <p className="hint">The model marks these as dynamic: they describe meaning (for example “reflect all applied discounts”), which no file check can prove.</p>
          <ul className="or-list">{judge.map((r) => <li key={r.id}><RuleText r={r} /></li>)}</ul>
        </details>
      )}
      {skipped.length > 0 && (
        <details className="why">
          <summary>{n(skipped.length)} rule{skipped.length === 1 ? '' : 's'} FiceCal could not run on this file</summary>
          <ul className="or-list">{skipped.map((r) => <li key={r.id}><RuleText r={r} /> <span className="hint">{r.note}</span></li>)}</ul>
        </details>
      )}

      <p className="note">
        FiceCal’s reading of the official requirements model ({report.source}), following the semantics of the FinOps Foundation’s focus_validator.
        It is not a certification; for that, run the official validator. Rule text: {report.license}
      </p>
    </section>
  );
}

function RuleText({ r }: { r: RuleResult }) {
  return (
    <>
      {r.text} <code className="or-id">{r.id}</code>
    </>
  );
}

function BrokenRow({ r }: { r: RuleResult }) {
  const sev = severityOf(r.keyword);
  return (
    <tr>
      <th scope="row">
        <RuleText r={r} />
        {r.note && <span className="hint or-note">{r.note}</span>}
      </th>
      <td><span className={`status ${sev === 'error' ? 's-bad' : 's-warn'}`}>{r.keyword}</span></td>
      <td>{n(r.violations)}</td>
      <td>{r.examples.map((x) => (x.row ? `${x.row}: ${x.value}` : x.value)).join(' · ')}</td>
    </tr>
  );
}
