import { useId } from 'react';
import { money } from '../lib/format';

interface Step {
  label: string;
  value: number;
  note: string;
}

/** Horizontal bars with the numbers written out, so the chart never relies on colour or hover. */
export function CostLadder({ steps, currency, baseline }: { steps: Step[]; currency: string; baseline: Step }) {
  const max = Math.max(baseline.value, ...steps.map((s) => s.value)) || 1;
  const all = [...steps, baseline];
  const capId = useId();
  return (
    <figure className="ladder" aria-labelledby={capId}>
      <figcaption id={capId}>Cost ladder: what one task really costs</figcaption>
      <ol>
        {all.map((s, idx) => (
          <li key={s.label} className={idx === all.length - 1 ? 'baseline' : undefined}>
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
