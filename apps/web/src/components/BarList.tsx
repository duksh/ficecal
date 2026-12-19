import { useId } from 'react';
import { money } from '../lib/format';

/** Labelled horizontal bars with values written out (no colour or hover needed). */
export function BarList({ title, items, currency }: { title: string; items: { name: string; value: number }[]; currency: string }) {
  const id = useId();
  const max = Math.max(...items.map((i) => Math.abs(i.value))) || 1;
  const total = items.reduce((s, i) => s + i.value, 0);
  return (
    <figure className="barlist" aria-labelledby={id}>
      <figcaption id={id}>{title}</figcaption>
      <ul>
        {items.map((i) => (
          <li key={i.name}>
            <span className="bl-label">{i.name}</span>
            <span className="bl-bar" aria-hidden="true">
              <span style={{ width: `${Math.max(1, (Math.abs(i.value) / max) * 100)}%` }} className={i.value < 0 ? 'neg' : undefined} />
            </span>
            <span className="bl-value">
              {money(i.value, currency)}
              {total > 0 && i.value > 0 && <span className="range"> {Math.round((i.value / total) * 100)}%</span>}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
