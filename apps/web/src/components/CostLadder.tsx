import { useId } from 'react';
import { money } from '../lib/format';

interface Step {
  label: string;
  value: number;
  note: string;
}

/** Horizontal bars with the numbers written out, so the chart never relies on colour or hover. */
export function CostLadder({
  steps,
  currency,
  baseline,
  caption = 'Cost ladder: what one task really costs',
}: {
  steps: Step[];
  currency: string;
  baseline?: Step;
  caption?: string;
}) {
  const all = baseline ? [...steps, baseline] : steps;
  const max = Math.max(...all.map((s) => s.value)) || 1;
  const capId = useId();
  return (
    <figure className="ladder" aria-labelledby={capId}>
      <figcaption id={capId}>{caption}</figcaption>
      <ol>
        {all.map((s, idx) => (
          <li key={s.label} className={baseline && idx === all.length - 1 ? 'baseline' : undefined}>
            <span className="ladder-label">{s.label}</span>
            <span className="ladder-bar" aria-hidden="true">
              <span style={{ width: `${Math.max(1, (s.value / max) * 100)}%` }} />
            </span>
            <span className="ladder-value">{money(s.value, currency)}</span>
            <span className="ladder-note">{s.note}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
