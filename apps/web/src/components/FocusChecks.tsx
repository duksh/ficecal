import { FOCUS_VERSION, type HeaderReport, type RowIssue } from '@ficecal/focus';

/** FOCUS column and row checks for any dataset. */
export function ChecksSection({ id, title, datasetName, header: h, issues }: { id: string; title: string; datasetName: string; header: HeaderReport; issues: RowIssue[] }) {
  const mandatoryTotal = h.present.Mandatory.length + h.missing.Mandatory.length;
  return (
    <section className="panel" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul>
        <li>Mandatory {datasetName} columns: {h.present.Mandatory.length} of {mandatoryTotal} present{h.missing.Mandatory.length > 0 && <>, <strong>missing: {h.missing.Mandatory.join(', ')}</strong></>}.</li>
        <li>Recommended columns: {h.present.Recommended.length} of {h.present.Recommended.length + h.missing.Recommended.length}. Conditional columns: {h.present.Conditional.length} of {h.present.Conditional.length + h.missing.Conditional.length} (needed only when your provider uses that feature).</li>
        <li>Custom columns (x_): {h.custom.length === 0 ? 'none' : h.custom.join(', ')}.</li>
        {h.duplicates.length > 0 && <li><strong>Duplicate column names:</strong> {h.duplicates.join(', ')}.</li>}
      </ul>
      {h.unknown.length > 0 && (
        <table className="data">
          <caption>Columns FiceCal does not recognise</caption>
          <thead><tr><th scope="col">Column</th><th scope="col">Hint</th></tr></thead>
          <tbody>{h.unknown.map((u) => <tr key={u.name}><th scope="row">{u.name}</th><td>{u.hint}</td></tr>)}</tbody>
        </table>
      )}
      {issues.length === 0 ? (
        <p>All rows passed the value checks (not empty where required, numbers, dates, JSON, allowed values, currency codes).</p>
      ) : (
        <table className="data">
          <caption>Row problems</caption>
          <thead><tr><th scope="col">Problem</th><th scope="col">Rows</th><th scope="col">Examples (row: value)</th></tr></thead>
          <tbody>
            {issues.map((i) => (
              <tr key={i.rule + i.column}>
                <th scope="row">{i.message}</th>
                <td>{i.count.toLocaleString('en-GB')}</td>
                <td>{i.examples.map((x) => `${x.row}: ${x.value === '' ? '(empty)' : x.value}`).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="note">
        These are practical checks taken from the FOCUS {FOCUS_VERSION} column definitions, not an official conformance certificate.
        Column definitions © FOCUS contributors, CC BY 4.0.
      </p>
    </section>
  );
}
