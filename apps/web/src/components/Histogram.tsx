import { useId } from 'react';

/** Distribution of Monte Carlo results: bars per bin, with P10/P50/P90 marked. */
export function Histogram({ samples, marks, fmt, caption, threshold }: {
  samples: number[]; marks: { label: string; value: number }[]; fmt: (v: number) => string; caption: string; threshold: number;
}) {
  const id = useId();
  const n = 30;
  const lo = samples[0] ?? 0, hi = samples[samples.length - 1] ?? 1;
  const w = (hi - lo) / n || 1;
  const bins = Array.from({ length: n }, () => 0);
  for (const s of samples) bins[Math.min(n - 1, Math.floor((s - lo) / w))]!++;
  const max = Math.max(...bins) || 1;
  const pos = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;
  return (
    <figure className="histogram" aria-labelledby={id}>
      <figcaption id={id}>{caption}</figcaption>
      <div className="h-plot" aria-hidden="true">
        {bins.map((c, k) => (
          <span key={k} className={lo + (k + 0.5) * w > threshold ? 'h-bar above' : 'h-bar'} style={{ height: `${(c / max) * 100}%` }}
            title={`${fmt(lo + k * w)} to ${fmt(lo + (k + 1) * w)}: ${c} runs`} />
        ))}
        {marks.map((m) => (
          <span key={m.label} className="h-mark" style={{ left: `${pos(m.value)}%` }}><span>{m.label}</span></span>
        ))}
      </div>
      <div className="h-axis" aria-hidden="true"><span>{fmt(lo)}</span><span>{fmt(hi)}</span></div>
    </figure>
  );
}
