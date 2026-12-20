/**
 * Unit economics cards for the business door:
 *  - Is each customer worth winning? (lifetime value against acquisition cost)
 *  - Margins over the next 12 months (gross and operating)
 *  - Cloud cost per customer by team or product (FOCUS Tags)
 */
import { useState } from 'react';
import type { Strings } from './strings';
import { convert, CURRENCIES, fmtMoney, fmtNumber, fmtPct, type Currency, type Lang } from './money';
import { customerValue, projectMonths, LTV_CAC_TARGET, PAYBACK_TARGET_MONTHS, type BusinessInputs } from './businessCheck';
import { splitCsvText, type TagSplit } from './tagSplit';
import { Badge, Chip, Kpi } from './ui';

interface CardProps {
  t: Strings;
  lang: Lang;
  cur: Currency;
}

const VALUE_KIND = { healthy: 'good', thin: 'warn', losing: 'bad', unknown: 'info' } as const;

export function ValueCard({ t, lang, cur, inputs, view }: CardProps & { inputs: BusinessInputs; view: 'board' | 'expert' }) {
  const b = t.biz.value;
  const m = (v: number) => fmtMoney(v, cur, lang);
  const v = customerValue(inputs);
  const months = (x: number) => t.biz.months(fmtNumber(x, lang, 1));
  return (
    <div className="fd-card" aria-labelledby="fd-value">
      <h2 id="fd-value">{b.title}</h2>
      <p className="fd-muted">{b.lead}</p>
      <Badge kind={VALUE_KIND[v.verdict]} label={b.verdict[v.verdict]} />
      <div className="fd-kpis fd-kpis-4">
        <Kpi label={b.lifetime} value={v.lifetimeMonths === null ? '—' : months(v.lifetimeMonths)} sub={v.lifetimeMonths === null ? b.noChurn : undefined} />
        <Kpi label={b.ltv} value={v.ltv === null ? '—' : m(v.ltv)} />
        <Kpi label={b.ratio} value={v.ratio === null ? '—' : b.ratioText(fmtNumber(v.ratio, lang, 1))} />
        <Kpi label={b.payback} value={v.paybackMonths === null ? '—' : months(v.paybackMonths)} />
      </div>
      <p className="fd-small">
        <Chip t={t} e="assumed" /> {b.rule}
      </p>
      <details className="fd-how" open={view === 'expert'}>
        <summary>{t.verdict.how}</summary>
        <p><code>{b.f1}</code></p>
        {v.lifetimeMonths !== null && (
          <p>
            <code>
              1 ÷ {fmtPct(inputs.churn!, lang, 1)} = {fmtNumber(v.lifetimeMonths, lang, 1)} · ({m(inputs.price)} − {m(inputs.price - v.margin)}) × {fmtNumber(v.lifetimeMonths, lang, 1)} = {m(v.ltv!)}
            </code>
          </p>
        )}
        <p><code>{b.f2}</code></p>
        {v.paybackMonths !== null && (
          <p>
            <code>
              {m(inputs.cac!)} ÷ {m(v.margin)} = {fmtNumber(v.paybackMonths, lang, 1)}
            </code>
          </p>
        )}
        <p className="fd-small">{b.like}</p>
        <p className="fd-small">
          LTV : CAC ≥ {LTV_CAC_TARGET} · CAC ≤ {PAYBACK_TARGET_MONTHS}
        </p>
      </details>
    </div>
  );
}

export function TrendCard({ t, lang, cur, inputs }: CardProps & { inputs: BusinessInputs }) {
  const b = t.biz.trend;
  const m = (v: number) => fmtMoney(v, cur, lang);
  const rows = projectMonths(inputs);
  if (!rows) {
    return (
      <div className="fd-card">
        <h2>{b.title}</h2>
        <p className="fd-muted">{b.needs}</p>
      </div>
    );
  }
  const first = rows[0]!;
  const last = rows[rows.length - 1]!;
  const pct = (x: number | null) => (x === null ? '—' : fmtPct(x, lang, 0));
  return (
    <div className="fd-card">
      <h2>{b.title}</h2>
      <p className="fd-muted">{b.lead}</p>
      <div className="fd-kpis">
        <Kpi label={b.gross} value={pct(first.grossMargin)} sub={b.grossHelp} />
        <Kpi label={b.operating} value={`${pct(first.operatingMargin)} → ${pct(last.operatingMargin)}`} sub={b.operatingHelp} />
      </div>
      <MarginChart t={t} lang={lang} values={rows.map((r) => r.operatingMargin ?? 0)} />
      <div className="fd-table-wrap">
        <table className="fd-checks fd-trend">
          <thead>
            <tr>
              <th scope="col">{b.month}</th>
              <th scope="col" className="fd-num">{b.customers}</th>
              <th scope="col" className="fd-num">{b.revenue}</th>
              <th scope="col" className="fd-num">{b.profit}</th>
              <th scope="col" className="fd-num">{b.operating}</th>
            </tr>
          </thead>
          <tbody>
            {rows.filter((_, k) => k % 3 === 0 || k === rows.length - 1).map((r) => (
              <tr key={r.month}>
                <td>{r.month + 1}</td>
                <td className="fd-num">{fmtNumber(r.customers, lang, 0)}</td>
                <td className="fd-num">{m(r.revenue)}</td>
                <td className={`fd-num ${r.profit < 0 ? 'fd-neg' : 'fd-pos'}`}>{m(r.profit)}</td>
                <td className="fd-num">{pct(r.operatingMargin)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MarginChart({ t, lang, values }: { t: Strings; lang: Lang; values: number[] }) {
  const W = 720, H = 180, L = 48, R = 16, T = 14, B = 26;
  const lo = Math.min(-0.1, ...values);
  const hi = Math.max(0.1, ...values);
  const X = (k: number) => L + (k / Math.max(1, values.length - 1)) * (W - L - R);
  const Y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const d = values.map((v, k) => `${k ? 'L' : 'M'}${X(k).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  return (
    <svg className="fd-spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t.biz.trend.chart}>
      <rect x={L} y={Y(0)} width={W - L - R} height={H - B - Y(0)} fill="#a3261f" opacity="0.06" />
      <line x1={L} y1={Y(0)} x2={W - R} y2={Y(0)} stroke="#14202b" strokeDasharray="4 4" />
      <text x={L - 6} y={Y(0) + 4} fontSize="11" fill="#4a5563" textAnchor="end">0%</text>
      <text x={W - R} y={Y(0) - 6} fontSize="11" fill="#4a5563" textAnchor="end">{t.biz.trend.zero}</text>
      <path d={d} stroke="#0b4f7c" strokeWidth="2.5" fill="none" />
      {values.map((v, k) => (
        <circle key={k} cx={X(k)} cy={Y(v)} r="3.5" fill={v >= 0 ? '#00704f' : '#a3261f'} />
      ))}
      <text x={L - 6} y={Y(hi) + 4} fontSize="11" fill="#4a5563" textAnchor="end">{fmtPct(hi, lang, 0)}</text>
      <text x={L - 6} y={Y(lo) + 4} fontSize="11" fill="#4a5563" textAnchor="end">{fmtPct(lo, lang, 0)}</text>
      <text x={L} y={H - 6} fontSize="11" fill="#4a5563">1</text>
      <text x={W - R} y={H - 6} fontSize="11" fill="#4a5563" textAnchor="end">{values.length}</text>
    </svg>
  );
}

export function TagCard({ t, lang, cur, customers, onUse }: CardProps & { customers?: number; onUse: (cloudPerCustomer: number) => void }) {
  const b = t.biz.tags;
  const [note, setNote] = useState<string | null>(null);
  const [split, setSplit] = useState<TagSplit | null>(null);
  const [key, setKey] = useState<string>('');
  const read = (text: string) => {
    const r = splitCsvText(text);
    if (!r.ok) {
      setSplit(null);
      return setNote(b.problem[r.problem]);
    }
    setSplit(r.split);
    setKey(r.split.keys[0]!);
    setNote(b.summary(fmtNumber(r.split.rows, lang, 0), r.split.months, r.split.currency));
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (/\.parquet$/i.test(f.name)) return setNote(b.parquet);
    setNote(b.reading);
    try {
      read(await readText(f));
    } catch (e) {
      setNote(b.failed((e as Error).message));
    }
  };
  const sample = async () => {
    setNote(b.reading);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL ?? '/'}samples/focus-1.5-sample.csv`);
      if (!res.ok) throw new Error(String(res.status));
      read(await res.text());
    } catch (e) {
      setNote(b.failed((e as Error).message));
    }
  };
  const billCur = split && (CURRENCIES as string[]).includes(split.currency) ? (split.currency as Currency) : null;
  const toPage = (x: number) => (billCur ? convert(x, billCur, cur) : x);
  const m = (v: number) => fmtMoney(v, billCur ?? cur, lang);
  const mp = (v: number) => fmtMoney(v, cur, lang);
  const groups = split && key ? split.groups[key] ?? [] : [];
  return (
    <div className="fd-card">
      <h2>{b.title}</h2>
      <p className="fd-muted">{b.lead}</p>
      <div className="fd-drop-actions">
        <label className="fd-btn">
          {b.choose}
          <input type="file" accept=".csv,text/csv" className="fd-sr" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <button type="button" className="fd-btn" onClick={sample}>{b.sample}</button>
      </div>
      <p className="fd-small" role="status">{note}</p>
      {split && (
        <>
          {split.keys.length > 1 && (
            <label className="fd-inline">
              {b.by}{' '}
              <select value={key} onChange={(e) => setKey(e.target.value)}>
                {split.keys.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
          )}
          <div className="fd-table-wrap">
            <table className="fd-checks">
              <thead>
                <tr>
                  <th scope="col">{split.keys.length > 1 ? b.value : key}</th>
                  <th scope="col" className="fd-num">{b.perMonth}</th>
                  <th scope="col" className="fd-num">{b.share}</th>
                  <th scope="col" className="fd-num">{b.perCustomer}</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.value ?? '∅'} className={g.value === null ? 'fd-untagged' : ''}>
                    <td>{g.value ?? b.untagged}</td>
                    <td className="fd-num">{m(g.perMonth)}</td>
                    <td className="fd-num">{fmtPct(g.share, lang, 1)}</td>
                    <td className="fd-num">{customers ? mp(toPage(g.perMonth) / customers) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fd-small">
            <Chip t={t} e="bill" /> {customers ? '' : b.needsCustomers}{' '}
            {billCur && billCur !== cur && (
              <>
                <Chip t={t} e="assumed" /> {b.fx(billCur, cur)}
              </>
            )}
          </p>
          {customers ? (
            <button type="button" className="fd-btn" onClick={() => onUse(toPage(split.perMonth) / customers)}>
              {b.use} ({mp(toPage(split.perMonth) / customers)})
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

/** File text, with a FileReader fallback for older browsers and test DOMs. */
function readText(f: File): Promise<string> {
  if (typeof f.text === 'function') return f.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsText(f);
  });
}
