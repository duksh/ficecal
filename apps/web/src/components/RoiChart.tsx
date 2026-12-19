import { useId, useState } from 'react';

export interface RoiSeries {
  name: string;
  /** Short label drawn at the end of the line. */
  short: string;
  color: string;
  dashed?: boolean;
  points: { r: number; roi: number }[];
}

const W = 640, H = 300, L = 56, R = 120, T = 16, B = 40;
const pctLabel = (x: number) => `${Math.round(x * 100)}%`;

/**
 * ROI (y) against the share of planned automation savings that arrive (x).
 * Thin lines, one y-axis, end labels + legend, hover crosshair, table view.
 */
export function RoiChart({ series, marker }: { series: RoiSeries[]; marker: number }) {
  const capId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.points.map((p) => p.roi));
  const lo = Math.min(0, ...all), hi = Math.max(0, ...all);
  const pad = (hi - lo) * 0.05 || 0.1;
  const y0 = lo - pad, y1 = hi + pad;
  const x = (r: number) => L + r * (W - L - R);
  const y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const ticks = niceTicks(y0, y1);
  const n = series[0]?.points.length ?? 0;
  const hp = hover === null ? null : series.map((s) => s.points[hover]!);

  // Spread end labels so they never overlap.
  const ends = series.map((s, i) => ({ i, y: y(s.points[s.points.length - 1]!.roi) })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k++) if (ends[k]!.y - ends[k - 1]!.y < 16) ends[k]!.y = ends[k - 1]!.y + 16;
  const endY = Object.fromEntries(ends.map((e) => [e.i, e.y]));

  return (
    <figure className="roichart" aria-labelledby={capId}>
      <figcaption id={capId}>Return on investment if only part of the planned automation savings arrive</figcaption>
      <ul className="legend" aria-hidden="true">
        {series.map((s) => (
          <li key={s.name}>
            <svg width="22" height="10"><line x1="0" y1="5" x2="22" y2="5" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? '5 3' : undefined} /></svg>
            {s.name}
          </li>
        ))}
      </ul>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Line chart; the same numbers are in the table below"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - box.left) / box.width) * W;
            const r = Math.min(1, Math.max(0, (px - L) / (W - L - R)));
            setHover(Math.round(r * (n - 1)));
          }}
          onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t === 0 ? 'zero' : 'grid'} />
              <text x={L - 8} y={y(t) + 4} textAnchor="end" className="tick">{pctLabel(t)}</text>
            </g>
          ))}
          {[0, 0.25, 0.5, 0.75, 1].map((r) => (
            <text key={r} x={x(r)} y={H - B + 18} textAnchor="middle" className="tick">{pctLabel(r)}</text>
          ))}
          <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" className="axis-title">Share of planned automation savings that arrive</text>
          <line x1={x(marker)} x2={x(marker)} y1={T} y2={H - B} className="marker" />
          {series.map((s, i) => (
            <g key={s.name}>
              <polyline fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeDasharray={s.dashed ? '6 4' : undefined}
                points={s.points.map((p) => `${x(p.r)},${y(p.roi)}`).join(' ')} />
              <text x={W - R + 8} y={endY[i]! + 4} className="end-label">{s.short} {pctLabel(s.points[s.points.length - 1]!.roi)}</text>
            </g>
          ))}
          {hp && hover !== null && (
            <g>
              <line x1={x(hover / (n - 1))} x2={x(hover / (n - 1))} y1={T} y2={H - B} className="crosshair" />
              {hp.map((p, i) => <circle key={i} cx={x(p.r)} cy={y(p.roi)} r="4.5" fill={series[i]!.color} stroke="#fff" strokeWidth="2" />)}
            </g>
          )}
        </svg>
        {hp && hover !== null && (
          <div className="tooltip" role="status" style={{ left: `${(x(hover / (n - 1)) / W) * 100}%` }}>
            <strong>{pctLabel(hover / (n - 1))} of savings arrive</strong>
            {hp.map((p, i) => <div key={i}>{series[i]!.name}: <strong>{pctLabel(p.roi)}</strong></div>)}
          </div>
        )}
      </div>
      <details className="why">
        <summary>Show as a table</summary>
        <table className="data">
          <thead><tr><th scope="col">Savings that arrive</th>{series.map((s) => <th key={s.name} scope="col">{s.name}</th>)}</tr></thead>
          <tbody>
            {series[0]!.points.filter((_, k) => k % 2 === 0).map((p, k) => (
              <tr key={p.r}><th scope="row">{pctLabel(p.r)}</th>{series.map((s) => <td key={s.name}>{pctLabel(s.points[k * 2]!.roi)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function niceTicks(lo: number, hi: number): number[] {
  const span = hi - lo;
  const step = [0.25, 0.5, 1, 2, 5].find((s) => span / s <= 6) ?? 10;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Math.round(t * 100) / 100);
  return out;
}
