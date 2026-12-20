/**
 * The business door of #/start: "Will my business make money? And when?"
 *
 * One live page, no stepper: move a number and the verdict, the chart and the
 * worked sums update. The cloud and AI checks feed the cost per customer, and
 * the what-ifs show their advice as moves between the fixed and per-customer columns.
 */
import type { ReactNode, RefObject } from 'react';
import type { Strings } from './strings';
import { convert, fmtMoney, fmtNumber, fmtPct, type Currency, type Lang } from './money';
import {
  aiSupportWhatIf,
  applyWhatIfs,
  commitWhatIf,
  evaluateBusiness,
  TICKETS_PER_CUSTOMER,
  type BusinessInputs,
  type BusinessResult,
  type WhatIfs,
} from './businessCheck';
import { DISCOUNT_1Y, STEADY_SHARE, TARGET_COVER, type Evidence } from './cloudCheck';
import { Badge, Chip, Kpi, ShareBox } from './ui';
import { TagCard, TrendCard, ValueCard } from './UnitCards';

type Door = 'business' | 'cloud' | 'ai';

const MONEY = ['fixed', 'price', 'other', 'cloud', 'ai'] as const;
type MoneyKey = (typeof MONEY)[number];

/** The answers as typed (strings, so a half-typed number is kept). */
export interface BusinessForm {
  fixed: string;
  price: string;
  other: string;
  cloud: string;
  ai: string;
  customers: string;
  /** Monthly growth in %. */
  growth: string;
  /** Customers who leave each month, in %. */
  churn: string;
  /** Cost to win one customer. */
  cac: string;
  /** Set while the cloud figure is the one taken from the cloud check. */
  cloudFrom?: 'check' | 'bill';
  /** Set while the AI figure is the one taken from the AI check. */
  aiFrom?: boolean;
}

/** What the other two checks can feed in, when they have been answered. */
export interface Feeds {
  cloud: { perCustomer: number; measured: boolean } | null;
  ai: { perCustomer: number } | null;
}

/** The café-style example (MUR): break-even at 500 customers, month 7 at 8% growth. */
export const EXAMPLE_BUSINESS_MUR: Required<BusinessInputs> = { fixed: 300_000, price: 1_000, other: 350, cloud: 50, ai: 0, customers: 300, growth: 0.08, churn: 0.03, cac: 2_000 };

const roundMoney = (x: number) => String(Math.abs(x) < 100 ? Math.round(x * 100) / 100 : Math.round(x));
const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

export function blankBusiness(cur: Currency): BusinessForm {
  const e = EXAMPLE_BUSINESS_MUR;
  const c = (k: MoneyKey) => roundMoney(convert(e[k], 'MUR', cur));
  return { fixed: c('fixed'), price: c('price'), other: c('other'), cloud: c('cloud'), ai: c('ai'), customers: String(e.customers), growth: String(e.growth * 100), churn: String(e.churn * 100), cac: roundMoney(convert(e.cac, 'MUR', cur)) };
}

export function businessFormOf(b: BusinessInputs): BusinessForm {
  return {
    fixed: String(b.fixed),
    price: String(b.price),
    other: String(b.other),
    cloud: String(b.cloud),
    ai: String(b.ai),
    customers: b.customers === undefined ? '' : String(b.customers),
    growth: b.growth === undefined ? '' : String(Math.round(b.growth * 1000) / 10),
    churn: b.churn === undefined ? '' : String(Math.round(b.churn * 1000) / 10),
    cac: b.cac === undefined ? '' : String(b.cac),
  };
}

export function convertBusinessForm(f: BusinessForm, from: Currency, to: Currency): BusinessForm {
  const next = { ...f };
  for (const k of [...MONEY, 'cac'] as const) {
    const v = num(f[k]);
    if (Number.isFinite(v)) next[k] = roundMoney(convert(v, from, to));
  }
  return next;
}

/** The answers as numbers, or null while one is missing or out of range. */
export function businessInputsOf(f: BusinessForm): BusinessInputs | null {
  const vals = MONEY.map((k) => num(f[k]));
  if (!vals.every((v) => v >= 0)) return null;
  const [fixed, price, other, cloud, ai] = vals as [number, number, number, number, number];
  const customers = f.customers.trim() === '' ? undefined : num(f.customers);
  const growth = f.growth.trim() === '' ? undefined : num(f.growth) / 100;
  if (customers !== undefined && !(customers >= 0)) return null;
  if (growth !== undefined && !(growth >= 0 && growth <= 1)) return null;
  const churn = f.churn.trim() === '' ? undefined : num(f.churn) / 100;
  const cac = f.cac.trim() === '' ? undefined : num(f.cac);
  if (churn !== undefined && !(churn >= 0 && churn <= 1)) return null;
  if (cac !== undefined && !(cac >= 0)) return null;
  return {
    fixed, price, other, cloud, ai,
    ...(customers !== undefined ? { customers } : {}),
    ...(growth !== undefined ? { growth } : {}),
    ...(churn !== undefined ? { churn } : {}),
    ...(cac !== undefined ? { cac } : {}),
  };
}

export function businessExample(cur: Currency): { inputs: BusinessInputs; result: BusinessResult } {
  const e = EXAMPLE_BUSINESS_MUR;
  const c = (k: MoneyKey) => convert(e[k], 'MUR', cur);
  const inputs = { fixed: c('fixed'), price: c('price'), other: c('other'), cloud: c('cloud'), ai: c('ai'), customers: e.customers, growth: e.growth };
  return { inputs, result: evaluateBusiness(inputs) };
}

/* ---------- Page ---------- */

interface Props {
  t: Strings;
  lang: Lang;
  cur: Currency;
  view: 'board' | 'expert';
  form: BusinessForm;
  setForm: (f: BusinessForm) => void;
  whatIfs: WhatIfs;
  setWhatIfs: (w: WhatIfs) => void;
  feeds: Feeds;
  start: (d: Door) => void;
  method: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

const STATE_KIND = { profit: 'good', even: 'info', loss: 'bad', never: 'bad' } as const;

export function Business(p: Props) {
  const { t, lang, cur, form, setForm, whatIfs, setWhatIfs, feeds, view } = p;
  const b = t.biz;
  const m = (v: number) => fmtMoney(v, cur, lang);
  const n0 = (v: number) => fmtNumber(v, lang, 0);
  const inputs = businessInputsOf(form);
  const set = (k: keyof BusinessForm, v: string) => {
    const next: BusinessForm = { ...form, [k]: v };
    if (k === 'cloud') delete next.cloudFrom;
    if (k === 'ai') delete next.aiFrom;
    setForm(next);
  };

  const fieldMax = (k: MoneyKey | 'customers' | 'cac', base: number) => Math.max(base, num(form[k]) || 0);
  const scale = (mur: number) => convert(mur, 'MUR', cur);

  const money = (s: string) => (Number.isFinite(num(s)) ? m(num(s)) : '—');
  const cloudEv: Evidence = form.cloudFrom === 'bill' ? 'bill' : 'input';
  const inputsCard = (
        <div className="fd-card fd-biz-in">
            <h2>{b.inputs}</h2>
            <Field id="fixed" label={b.fixed} value={form.fixed} onChange={(v) => set('fixed', v)} max={fieldMax('fixed', scale(2_000_000))} shown={money(form.fixed)} />
            <Field id="price" label={b.price} value={form.price} onChange={(v) => set('price', v)} max={fieldMax('price', scale(5_000))} shown={money(form.price)} />
            <Field id="other" label={b.other} value={form.other} onChange={(v) => set('other', v)} max={fieldMax('other', scale(3_000))} shown={money(form.other)} />
            <div className="fd-parts">
              <Field id="cloud" label={b.cloud} value={form.cloud} onChange={(v) => set('cloud', v)} max={fieldMax('cloud', scale(500))} shown={money(form.cloud)} chip={<Chip t={t} e={cloudEv} />} small />
              {feeds.cloud && form.cloudFrom === undefined && (
                <button type="button" className="fd-link" onClick={() => setForm({ ...form, cloud: roundMoney(feeds.cloud!.perCustomer), cloudFrom: feeds.cloud!.measured ? 'bill' : 'check' })}>
                  {b.useCloud(m(feeds.cloud.perCustomer))}
                </button>
              )}
              <Field id="ai" label={b.ai} value={form.ai} onChange={(v) => set('ai', v)} max={fieldMax('ai', scale(500))} shown={money(form.ai)} chip={<Chip t={t} e="input" />} small />
              {feeds.ai && !form.aiFrom && (
                <button type="button" className="fd-link" onClick={() => setForm({ ...form, ai: roundMoney(feeds.ai!.perCustomer), aiFrom: true })}>
                  {b.useAi(m(feeds.ai.perCustomer))}
                </button>
              )}
              <p className="fd-total">
                <span>{b.costPer}</span>
                <strong>{inputs ? m(inputs.other + inputs.cloud + inputs.ai) : '—'}</strong>
              </p>
            </div>
            <h3 className="fd-kicker">{b.optional}</h3>
            <Field id="customers" label={b.customers} value={form.customers} onChange={(v) => set('customers', v)} max={fieldMax('customers', 2_000)} shown={Number.isFinite(num(form.customers)) ? n0(num(form.customers)) : '—'} step={1} />
            <Field id="growth" label={b.growth} value={form.growth} onChange={(v) => set('growth', v)} max={30} shown={Number.isFinite(num(form.growth)) ? fmtPct(num(form.growth) / 100, lang, 1) : '—'} step={0.5} />
            <h3 className="fd-kicker">{b.keepWin}</h3>
            <Field id="churn" label={b.churn} value={form.churn} onChange={(v) => set('churn', v)} max={20} shown={Number.isFinite(num(form.churn)) ? fmtPct(num(form.churn) / 100, lang, 1) : '—'} step={0.5} />
            <Field id="cac" label={b.cac} value={form.cac} onChange={(v) => set('cac', v)} max={fieldMax('cac', scale(10_000))} shown={money(form.cac)} />
          </div>
  );

  // Same tree shape as the answer below, so the inputs keep focus while a field is half-typed.
  let body = (
    <>
      <div className="fd-biz-grid">
        {inputsCard}
        <div className="fd-card fd-biz-out">
          <p role="alert" className="fd-error">{t.q.invalid}</p>
        </div>
      </div>
    </>
  );
  let shared = null;
  if (inputs) {
    const base = evaluateBusiness(inputs);
    const applied = applyWhatIfs(inputs, whatIfs, cur);
    const r = evaluateBusiness(applied.inputs, applied.setup);
    const after = applied.inputs;
    const beTxt = r.breakEven === null ? '—' : n0(r.breakEven);
    const sentence =
      r.state === 'never'
        ? b.sNever
        : r.state === 'profit'
          ? b.sProfit(m(r.profitToday!), beTxt)
          : r.state === 'even'
            ? b.sEven(beTxt)
            : r.profitToday === null
              ? b.sLossNoToday(beTxt)
              : b.sLoss(m(-r.profitToday), beTxt, r.months !== null ? b.whenIn(n0(r.months)) : (after.growth ?? 0) > 0 && (after.customers ?? 0) > 0 ? b.whenNever : '');
    const when =
      r.breakEven === null || r.profitToday === null ? '—' : r.months === 0 ? b.now : r.months === null ? b.notAtGrowth : b.months(n0(r.months));
    const commit = commitWhatIf(inputs);
    const aiS = aiSupportWhatIf(cur);
    const arrow = (a: string, c: string) => (a === c ? c : `${a} → ${c}`);
    const anyWhatIf = whatIfs.commit || whatIfs.aiSupport;
    shared = { check: 'business' as const, business: inputs, whatIfs, cur, lang };

    body = (
      <>
        <div className="fd-biz-grid">
          {inputsCard}

          <div className="fd-card fd-biz-out" aria-live="polite">
            <Badge kind={STATE_KIND[r.state]} label={b.state[r.state]} />
            <p className="fd-lead fd-biz-sentence">{sentence}</p>
            <div className="fd-kpis fd-kpis-4">
              <Kpi label={b.kpi.be} value={beTxt} sub={b.kpi.beSub} />
              <Kpi label={b.kpi.when} value={when} sub={r.months === 0 ? b.cashNone : b.whenSub} />
              <Kpi label={b.kpi.cash} value={r.cash === null ? '—' : m(r.cash)} sub={r.cash === 0 ? b.cashNone : b.cashSub} />
              <Kpi label={b.kpi.price} value={r.priceToday === null ? '—' : m(r.priceToday)} sub={b.priceSub} />
            </div>
            <Chart t={t} lang={lang} inputs={after} result={r} />
            <details className="fd-how" open={view === 'expert'}>
              <summary>{t.verdict.how}</summary>
              <p><code>{b.f1}</code></p>
              <p>
                <code>{m(after.fixed)} ÷ ({m(after.price)} − {m(r.costPerCustomer)}) = {r.breakEven === null ? '—' : fmtNumber(after.fixed / r.margin, lang, 1)} → {beTxt}</code>
              </p>
              <p><code>{b.f2}</code></p>
              {r.months !== null && r.months > 0 && after.customers !== undefined && after.growth !== undefined && (
                <p>
                  <code>
                    {n0(after.customers)} × (1 + {fmtPct(after.growth, lang, 1)})^{n0(r.months)} = {n0(after.customers * (1 + after.growth) ** r.months)} ≥ {beTxt}
                  </code>
                </p>
              )}
              <p><code>{b.f3}</code></p>
              <p className="fd-small">{b.like}</p>
            </details>
          </div>
        </div>

        <div className="fd-card">
          <h2>{b.whatIf}</h2>
          <p className="fd-muted">{b.whatIfLead}</p>
          <div className="fd-grid fd-whatifs">
            <label className={`fd-whatif${whatIfs.commit ? ' fd-on' : ''}${commit ? '' : ' fd-off'}`}>
              <input type="checkbox" checked={whatIfs.commit} disabled={!commit} onChange={(e) => setWhatIfs({ ...whatIfs, commit: e.target.checked })} />
              <span>
                <strong>{b.commit[0]}</strong>
                <span>{commit ? b.commit[1] : b.commitNeeds}</span>
                <Chip t={t} e="cited" />
              </span>
            </label>
            <label className={`fd-whatif${whatIfs.aiSupport ? ' fd-on' : ''}`}>
              <input type="checkbox" checked={whatIfs.aiSupport} onChange={(e) => setWhatIfs({ ...whatIfs, aiSupport: e.target.checked })} />
              <span>
                <strong>{b.aiSupport[0]}</strong>
                <span>{b.aiSupport[1]}</span>
                <Chip t={t} e="assumed" />
              </span>
            </label>
          </div>
          <div className="fd-kpis">
            <Kpi label={b.delta.be} value={arrow(base.breakEven === null ? '—' : n0(base.breakEven), beTxt)} />
            <Kpi label={b.delta.v} value={arrow(m(base.costPerCustomer), m(r.costPerCustomer))} />
            <Kpi label={b.delta.fixed} value={arrow(m(inputs.fixed), m(after.fixed))} />
          </div>
          {whatIfs.commit && commit && inputs.customers !== undefined && (
            <p className="fd-small">{b.commitTrade(m(commit.fixedAdd), n0(Math.round(inputs.customers * commit.breakEvenUse)))}</p>
          )}
          {whatIfs.aiSupport && <p className="fd-small">{b.aiTrade(m(aiS.handPerTicket), m(aiS.aiPerTicket), m(aiS.setup))}</p>}
          {anyWhatIf && (
            <ul className="fd-assume">
              {whatIfs.commit && (
                <>
                  <li><Chip t={t} e="assumed" /> {b.assume.steady} <strong>{fmtPct(STEADY_SHARE.value! * TARGET_COVER.value!, lang)}</strong></li>
                  <li>
                    <Chip t={t} e="cited" /> {b.assume.discount} <strong>{fmtPct(DISCOUNT_1Y.value!, lang)}</strong> <a href={DISCOUNT_1Y.source}>{t.verdict.source}</a>
                  </li>
                </>
              )}
              {whatIfs.aiSupport && (
                <>
                  <li><Chip t={t} e="assumed" /> {b.assume.tickets} <strong>{fmtNumber(TICKETS_PER_CUSTOMER, lang, 1)}</strong></li>
                  <li><Chip t={t} e="assumed" /> {t.aiAssume.setup} <strong>{m(aiS.setup)}</strong></li>
                </>
              )}
            </ul>
          )}
        </div>

        <ValueCard t={t} lang={lang} cur={cur} inputs={after} view={view} />
        <TrendCard t={t} lang={lang} cur={cur} inputs={after} />
        <TagCard t={t} lang={lang} cur={cur} customers={inputs.customers} onUse={(v) => setForm({ ...form, cloud: roundMoney(v), cloudFrom: 'bill' })} />

        <div className="fd-card">
          <h2>{b.feedTitle}</h2>
          <p className="fd-muted">{b.feedLead}</p>
          <div className="fd-grid fd-feed">
            {b.feed.map(([h, d], k) => (
              <div key={h} className={k === 3 ? 'fd-feed-end' : ''}>
                <strong>{h}</strong>
                <span>{d}</span>
              </div>
            ))}
          </div>
          {view === 'expert' && (
            <p className="fd-expert">
              {['BilledCost', 'EffectiveCost', 'ChargePeriodStart', 'PricingCategory', 'CommitmentDiscountId', 'ServiceCategory'].map((c) => <code key={c}>{c}</code>)}
            </p>
          )}
        </div>
      </>
    );
  }

  return (
    <section className="fd-section fd-biz">
      <h1 ref={p.headingRef} tabIndex={-1}>{b.title}</h1>
      <p className="fd-lead">{b.lead}</p>
      {body}
      {shared && <ShareBox t={t} shared={shared} />}
      <div className="fd-card">
        <h2>{t.verdict.next}</h2>
        <ol>{b.next.map((i) => <li key={i}>{i}</li>)}</ol>
      </div>
      <div className="fd-ctas">
        <button type="button" className="fd-btn" onClick={() => p.start('cloud')}>{t.hero.cloudCta}</button>
        <button type="button" className="fd-btn" onClick={() => p.start('ai')}>{t.hero.aiCta}</button>
        <button type="button" className="fd-btn" onClick={p.method}>{t.method.nav}</button>
      </div>
    </section>
  );
}

/** A number with a slider beside it: the slider for feel, the box for an exact figure. */
function Field({ id, label, value, onChange, max, shown, step, chip, small }: { id: string; label: readonly string[]; value: string; onChange: (v: string) => void; max: number; shown: string; step?: number; chip?: ReactNode; small?: boolean }) {
  const sliderStep = step ?? niceStep(max / 200);
  return (
    <div className={`fd-slider${small ? ' fd-slider-small' : ''}`}>
      <div className="fd-slider-head">
        <label htmlFor={`fd-b-${id}`}>{label[0]}</label>
        {chip}
        <strong aria-hidden="true">{shown}</strong>
      </div>
      <div className="fd-slider-row">
        <input type="range" aria-label={label[0]} min={0} max={max} step={sliderStep} value={Number(value) || 0} onChange={(e) => onChange(e.target.value)} />
        <input id={`fd-b-${id}`} aria-describedby={`fd-b-${id}-hint`} type="number" inputMode="decimal" min={0} value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
      {!small && <p className="fd-small" id={`fd-b-${id}-hint`}>{label[1]}</p>}
      {small && <span className="fd-sr" id={`fd-b-${id}-hint`}>{label[1]}</span>}
    </div>
  );
}

function niceStep(x: number): number {
  if (!(x > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  return p * (x / p >= 5 ? 5 : x / p >= 2 ? 2 : 1);
}

/* ---------- Chart ---------- */

/** Revenue and total cost against customers: the gap left of break-even is the loss, right of it the profit. */
function Chart({ t, lang, inputs, result }: { t: Strings; lang: Lang; inputs: BusinessInputs; result: BusinessResult }) {
  const b = t.biz;
  const W = 720, H = 300, L = 56, R = 16, T = 16, B = 40;
  const n0 = inputs.customers ?? 0;
  const be = result.breakEven;
  const xmax = Math.max(100, Math.ceil(Math.max((be ?? 0) * 2, n0 * 1.5, 10) / 100) * 100);
  const v = result.costPerCustomer;
  const yTop = Math.max(inputs.price * xmax, inputs.fixed + v * xmax, 1);
  const X = (n: number) => L + (n / xmax) * (W - L - R);
  const Y = (y: number) => H - B - (y / yTop) * (H - B - T);
  const pt = (n: number, y: number) => `${X(n).toFixed(1)} ${Y(y).toFixed(1)}`;
  const rev = `M${pt(0, 0)} L${pt(xmax, inputs.price * xmax)}`;
  const cost = `M${pt(0, inputs.fixed)} L${pt(xmax, inputs.fixed + v * xmax)}`;
  const beIn = be !== null && be <= xmax;
  const beY = beIn ? inputs.price * be : 0;
  const loss = beIn ? `M${pt(0, 0)} L${pt(be, beY)} L${pt(0, inputs.fixed)} Z` : `M${pt(0, 0)} L${pt(xmax, inputs.price * xmax)} L${pt(xmax, inputs.fixed + v * xmax)} L${pt(0, inputs.fixed)} Z`;
  const profit = beIn ? `M${pt(be, beY)} L${pt(xmax, inputs.price * xmax)} L${pt(xmax, inputs.fixed + v * xmax)} Z` : '';
  const fmt = (n: number) => fmtNumber(n, lang, 0);
  return (
    <figure className="fd-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={b.chart}>
        <line x1={L} y1={H - B} x2={W - R} y2={H - B} stroke="#9aa3ad" />
        <line x1={L} y1={T} x2={L} y2={H - B} stroke="#9aa3ad" />
        <path d={loss} fill="#a3261f" opacity="0.12" />
        {profit && <path d={profit} fill="#00704f" opacity="0.14" />}
        <path d={cost} stroke="#a3261f" strokeWidth="2.5" fill="none" />
        <path d={rev} stroke="#00704f" strokeWidth="2.5" fill="none" />
        {n0 > 0 && n0 <= xmax && (
          <g>
            <line x1={X(n0)} y1={T} x2={X(n0)} y2={H - B} stroke="#14202b" strokeDasharray="4 4" />
            <text x={X(n0) + 6} y={T + 12} fontSize="12" fill="#14202b">{b.today}</text>
          </g>
        )}
        {beIn && (
          <g>
            <circle cx={X(be)} cy={Y(beY)} r="6" fill="#0b4f7c" stroke="#fff" strokeWidth="2" />
            <text x={X(be) + 10} y={Y(beY) + 22} fontSize="13" fontWeight="700" fill="#0b4f7c">{b.beAt(fmt(be))}</text>
          </g>
        )}
        <text x={L + 8} y={Y(inputs.fixed) + 18} fontSize="12" fontWeight="700" fill="#a3261f">{b.lossZone}</text>
        {profit && <text x={W - R - 8} y={T + 50} fontSize="12" fontWeight="700" fill="#00704f" textAnchor="end">{b.profitZone}</text>}
        <text x={L} y={H - 12} fontSize="12" fill="#4a5563">0</text>
        <text x={(L + W - R) / 2} y={H - 12} fontSize="12" fill="#4a5563" textAnchor="middle">{b.xAxis}</text>
        <text x={W - R} y={H - 12} fontSize="12" fill="#4a5563" textAnchor="end">{fmt(xmax)}</text>
      </svg>
      <figcaption className="fd-legend">
        <span className="fd-key fd-key-cost">{b.cost}</span>
        <span className="fd-key fd-key-rev">{b.revenue}</span>
      </figcaption>
    </figure>
  );
}
