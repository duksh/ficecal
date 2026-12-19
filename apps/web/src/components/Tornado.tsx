import { useId } from 'react';
import type { TornadoBar } from '@ficecal/engine';

/**
 * Tornado chart: one row per input, bars from the base result to the result
 * with that input at its low and its high value. Largest swing on top.
 */
export function Tornado({ base, bars, fmt, caption, fmtInput }: {
  base: number; bars: TornadoBar[]; fmt: (v: number) => string; caption: string; fmtInput: (id: string, v: number) => string;
}) {
  const id = useId();
  const vals = bars.flatMap((b) => [b.atLow, b.atHigh]).concat(base).filter(Number.isFinite);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || 1;
  const pos = (v: number) => ((v - lo) / span) * 100;
  return (
    <figure className="tornado" aria-labelledby={id}>
      <figcaption id={id}>{caption}</figcaption>
      <ul className="legend" aria-hidden="true">
        <li><span className="swatch t-low" /> input at its low value</li>
        <li><span className="swatch t-high" /> input at its high value</li>
        <li><span className="swatch t-base" /> base result {fmt(base)}</li>
      </ul>
      <ol>
        {bars.map((b) => {
          const seg = (v: number, cls: string) => {
            const a = Math.min(pos(v), pos(base)), w = Math.abs(pos(v) - pos(base));
            return <span className={`t-bar ${cls}`} style={{ left: `${a}%`, width: `${Math.max(w, 0.5)}%` }} />;
          };
          return (
            <li key={b.id}>
              <span className="t-label">{b.label}<span className="range"> {fmtInput(b.id, b.low)} to {fmtInput(b.id, b.high)}</span></span>
              <span className="t-track" aria-hidden="true">
                {seg(b.atLow, 't-low')}
                {seg(b.atHigh, 't-high')}
                <span className="t-base-line" style={{ left: `${pos(base)}%` }} />
              </span>
              <span className="t-values">{fmt(Math.min(b.atLow, b.atHigh))} to {fmt(Math.max(b.atLow, b.atHigh))}</span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
