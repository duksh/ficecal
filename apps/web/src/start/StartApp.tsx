/**
 * #/start — the executive front door.
 *
 * A standalone page with its own header, footer and styles (all under .fd),
 * so the panel screens, the shared header and the Home page are untouched
 * while the FiceCal 2.0.0-panel.1 freeze runs. Not linked from the main menu.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { FICECAL_RELEASE } from '../lib/release';
import { STRINGS, type Strings } from './strings';
import { CURRENCIES, FX_AS_OF, PER_USD, convert, fmtMoney, fmtNumber, fmtPct, type Currency, type Lang } from './money';
import { evaluateCloud, type CloudInputs, type CloudResult, type Evidence, type MeasuredFacts } from './cloudCheck';
import { measureBill } from './billCheck';
import { aiBoardChecks, cloudBoardChecks, type BoardCheck, type CheckStatus } from './boardChecks';
import { analyseFile } from '../lib/focusFile';
import { evaluateAi, PRESETS, TASKS, type AiCheck, type TaskKind } from './aiCheck';
import { fromQuery, queryFromHash, shareUrl, type Shared } from './share';
import { Badge, Chip, Kpi, ShareBox } from './ui';
import { Business, businessExample, blankBusiness, businessFormOf, convertBusinessForm, type BusinessForm, type Feeds } from './Business';
import type { WhatIfs } from './businessCheck';
import './start.css';

type Screen = 'home' | 'pick' | 'business' | 'cloud' | 'ai' | 'verdict' | 'about' | 'onepager' | 'method';
type Check = 'cloud' | 'ai';
/** The three doors: the business check is the main one; cloud and AI feed its cost per customer. */
type Door = 'business' | Check;
type View = 'board' | 'expert';

/** Figures read from a FOCUS bill, and the answers they filled in (so an edit drops the "From your bill" label). */
interface FromBill { facts: MeasuredFacts; bill: string; cover: string }
interface CloudForm { bill: string; cover: string; traced: string; customers: string; fromBill?: FromBill }
interface AiForm { task: TaskKind; volume: string; hand: string }

const EXAMPLE_CLOUD_MUR = { bill: 2_000_000, cover: 0.25, traced: 0.65 };
const EXAMPLE_AI_MUR = { task: 'support' as TaskKind, volume: 20_000, hand: 95 };

const CLOUD_COLUMNS = ['BilledCost', 'EffectiveCost', 'ListCost', 'PricingCategory', 'CommitmentDiscountStatus', 'Tags', 'ChargeCategory', 'ConsumedQuantity'];
const AI_COLUMNS = ['ServiceCategory', 'ConsumedQuantity', 'ConsumedUnit', 'ListUnitPrice', 'EffectiveCost', 'SkuId'];

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
const round = (x: number) => String(Math.round(x));

function blankCloud(cur: Currency): CloudForm {
  return { bill: round(convert(EXAMPLE_CLOUD_MUR.bill, 'MUR', cur)), cover: '25', traced: '65', customers: '' };
}
function blankAi(cur: Currency): AiForm {
  return { task: 'support', volume: String(EXAMPLE_AI_MUR.volume), hand: String(Math.round(convert(EXAMPLE_AI_MUR.hand, 'MUR', cur) * 100) / 100) };
}

export function cloudInputsOf(f: CloudForm): CloudInputs | null {
  const bill = num(f.bill);
  const cover = num(f.cover) / 100;
  const traced = num(f.traced) / 100;
  const customers = f.customers.trim() === '' ? undefined : num(f.customers);
  if (!(bill > 0) || !(cover >= 0 && cover <= 1) || !(traced >= 0 && traced <= 1)) return null;
  if (customers !== undefined && !(customers > 0)) return null;
  const measured = measuredOf(f);
  return { bill, cover, traced, ...(customers ? { customers } : {}), ...(measured ? { measured } : {}) };
}

/** The bill's facts, while the bill answer is still the one read from the file. */
function measuredOf(f: CloudForm): MeasuredFacts | undefined {
  const b = f.fromBill;
  if (!b || b.bill !== f.bill) return undefined;
  return { ...b.facts, coverMeasured: b.facts.coverMeasured && b.cover === f.cover };
}

const pctText = (share: number) => String(Math.round(share * 1000) / 10);

/** What the cloud and AI checks can feed into the business check's cost per customer, when they have been answered. */
function feedsOf(cloud: CloudForm, ai: AiForm, biz: BusinessForm, cur: Currency, answered: Record<Check, boolean>): Feeds {
  const bizCustomers = num(biz.customers);
  const ci = answered.cloud ? cloudInputsOf(cloud) : null;
  let cloudFeed: Feeds['cloud'] = null;
  if (ci) {
    const customers = ci.customers ?? (bizCustomers > 0 ? bizCustomers : undefined);
    if (customers) cloudFeed = { perCustomer: ci.bill / customers, measured: Boolean(ci.measured) };
  }
  let aiFeed: Feeds['ai'] = null;
  const volume = num(ai.volume);
  const hand = num(ai.hand);
  if (answered.ai && volume > 0 && hand >= 0 && bizCustomers > 0) {
    const res = evaluateAi({ task: ai.task, tasksPerMonth: volume, humanCostPerTask: hand, currency: cur });
    aiFeed = { perCustomer: (res.result.blendedCostPerTask.value * volume) / bizCustomers };
  }
  return { cloud: cloudFeed, ai: aiFeed };
}

function readShared(): Shared | null {
  if (typeof window === 'undefined') return null;
  return fromQuery(queryFromHash(window.location.hash));
}

export function StartApp() {
  const shared = useMemo(readShared, []);
  const [lang, setLang] = useState<Lang>(shared?.lang ?? 'en');
  const [cur, setCur] = useState<Currency>(shared?.cur ?? 'MUR');
  const [view, setView] = useState<View>('board');
  const [screen, setScreen] = useState<Screen>(shared ? (shared.check === 'business' ? 'business' : 'verdict') : 'home');
  const [check, setCheck] = useState<Check>(shared && shared.check !== 'business' ? shared.check : 'cloud');
  const [biz, setBiz] = useState<BusinessForm>(() => (shared?.check === 'business' ? businessFormOf(shared.business) : blankBusiness(shared?.cur ?? 'MUR')));
  const [whatIfs, setWhatIfs] = useState<WhatIfs>(shared?.check === 'business' ? shared.whatIfs : { commit: false, aiSupport: false });
  const [step, setStep] = useState(0);
  /** Which checks the visitor has answered: only those may feed the business check (the forms start pre-filled with examples). */
  const [answered, setAnswered] = useState<Record<Check, boolean>>({ cloud: shared?.check === 'cloud', ai: shared?.check === 'ai' });
  const [cloud, setCloud] = useState<CloudForm>(() =>
    shared?.check === 'cloud'
      ? {
          bill: String(shared.cloud.bill),
          cover: pctText(shared.cloud.cover),
          traced: pctText(shared.cloud.traced),
          customers: shared.cloud.customers ? String(shared.cloud.customers) : '',
          ...(shared.cloud.measured
            ? { fromBill: { facts: shared.cloud.measured, bill: String(shared.cloud.bill), cover: pctText(shared.cloud.cover) } }
            : {}),
        }
      : blankCloud(shared?.cur ?? 'MUR'),
  );
  const [ai, setAi] = useState<AiForm>(() =>
    shared?.check === 'ai' ? { task: shared.task, volume: String(shared.volume), hand: String(shared.hand) } : blankAi(shared?.cur ?? 'MUR'),
  );
  const t = STRINGS[lang];
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const go = (s: Screen) => {
    setScreen(s);
    requestAnimationFrame(() => headingRef.current?.focus());
  };
  const start = (d: Door) => {
    if (d === 'business') return go('business');
    setCheck(d);
    setStep(0);
    go(d);
  };

  /** Switching currency converts the money answers, so the verdict keeps its meaning. */
  const changeCurrency = (next: Currency) => {
    const conv = (s: string, digits = 0) => {
      const v = num(s);
      if (!Number.isFinite(v)) return s;
      const f = 10 ** digits;
      return String(Math.round(convert(v, cur, next) * f) / f);
    };
    setCloud((c) => {
      const bill = conv(c.bill);
      const b = c.fromBill;
      if (!b || b.bill !== c.bill) return { ...c, bill, fromBill: undefined };
      const unused = convert(b.facts.unusedPerMonth, cur, next);
      return { ...c, bill, fromBill: { ...b, bill, facts: { ...b.facts, unusedPerMonth: Math.round(unused * 100) / 100 } } };
    });
    setAi((a) => ({ ...a, hand: conv(a.hand, 2) }));
    setBiz((b) => convertBusinessForm(b, cur, next));
    setCur(next);
  };

  /** A FOCUS bill was read: fill the answers from it and ask only what the bill cannot tell. */
  const [billNote, setBillNote] = useState<string | null>(null);
  const loadBill = async (file: File) => {
    setBillNote(t.bill.reading);
    try {
      const reading = measureBill(await analyseFile(file));
      if (!reading.ok) return setBillNote(t.bill.problem(reading.problem));
      const m = reading.bill;
      const bill = String(Math.round(m.bill));
      const cover = m.cover === null ? cloud.cover : pctText(m.cover);
      setCur(m.currency);
      setCloud((c) => ({
        ...c,
        bill,
        cover,
        fromBill: {
          bill,
          cover,
          facts: { months: m.months, unusedPerMonth: Math.round(m.unusedPerMonth * 100) / 100, utilisation: m.utilisation, coverMeasured: m.cover !== null },
        },
      }));
      setBillNote(t.bill.loaded(m.months, m.rows, m.currency, m.cover !== null));
      setCheck('cloud');
      // Skip what the bill answered: go to the cover question if it could not be read, else to owners.
      setStep(m.cover === null ? 1 : 2);
      go('cloud');
    } catch (e) {
      setBillNote(t.bill.failed((e as Error).message));
    }
  };
  const sampleUrl = `${import.meta.env.BASE_URL ?? '/'}samples/focus-1.5-sample.csv`;
  const loadSample = async () => {
    try {
      const res = await fetch(sampleUrl);
      if (!res.ok) throw new Error(String(res.status));
      await loadBill(new File([await res.text()], 'focus-1.5-sample.csv', { type: 'text/csv' }));
    } catch (e) {
      setBillNote(t.bill.failed((e as Error).message));
    }
  };
  const drop = <BillDrop t={t} onFile={loadBill} onSample={loadSample} note={billNote} />;

  return (
    <div className="fd" data-view={view}>
      <a className="fd-skip" href="#main">{t.skip}</a>
      <header className="fd-head">
        <button type="button" className="fd-brand" onClick={() => go('home')}>
          FiceCal
        </button>
        <nav aria-label={t.nav.quick} className="fd-nav">
          <button type="button" onClick={() => go('pick')}>{t.nav.quick}</button>
          <button type="button" onClick={() => go('method')}>{t.method.nav}</button>
          <button type="button" onClick={() => go('about')}>{t.nav.about}</button>
          <a href="#/home">{t.nav.toolkit}</a>
        </nav>
        <div className="fd-prefs">
          <fieldset className="fd-toggle">
            <legend>{t.nav.view}</legend>
            {(['board', 'expert'] as View[]).map((v) => (
              <label key={v}>
                <input type="radio" name="fd-view" value={v} checked={view === v} onChange={() => setView(v)} />
                {t.nav[v]}
              </label>
            ))}
          </fieldset>
          <label>
            <span className="fd-sr">{t.nav.language}</span>
            <select aria-label={t.nav.language} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="en">English</option>
              <option value="fr">Français</option>
            </select>
          </label>
          <label>
            <span className="fd-sr">{t.nav.currency}</span>
            <select aria-label={t.nav.currency} value={cur} onChange={(e) => changeCurrency(e.target.value as Currency)}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="fd-main">
        {screen === 'home' && <Home t={t} lang={lang} cur={cur} start={start} headingRef={headingRef} drop={drop} />}
        {screen === 'pick' && <Pick t={t} start={start} headingRef={headingRef} />}
        {screen === 'business' && (
          <Business t={t} lang={lang} cur={cur} view={view} form={biz} setForm={setBiz} whatIfs={whatIfs} setWhatIfs={setWhatIfs} feeds={feedsOf(cloud, ai, biz, cur, answered)} start={start} method={() => go('method')} headingRef={headingRef} />
        )}
        {screen === 'cloud' && (
          <CloudQuestions t={t} cur={cur} form={cloud} setForm={setCloud} drop={drop} note={billNote} step={step} setStep={setStep} done={() => { setAnswered((a) => ({ ...a, cloud: true })); go('verdict'); }} back={() => go('pick')} headingRef={headingRef} />
        )}
        {screen === 'ai' && (
          <AiQuestions t={t} cur={cur} form={ai} setForm={setAi} step={step} setStep={setStep} done={() => { setAnswered((a) => ({ ...a, ai: true })); go('verdict'); }} back={() => go('pick')} headingRef={headingRef} />
        )}
        {screen === 'verdict' && (
          <Verdict t={t} lang={lang} cur={cur} view={view} check={check} cloud={cloud} ai={ai} start={start} again={() => go('home')} onePager={() => go('onepager')} method={() => go('method')} headingRef={headingRef} />
        )}
        {screen === 'onepager' && (
          <OnePager t={t} lang={lang} cur={cur} view={view} check={check} cloud={cloud} ai={ai} start={start} again={() => go('verdict')} onePager={() => go('onepager')} method={() => go('method')} headingRef={headingRef} />
        )}
        {screen === 'method' && <Method t={t} lang={lang} cur={cur} headingRef={headingRef} />}
        {screen === 'about' && <About t={t} headingRef={headingRef} />}
      </main>

      <footer className="fd-foot">
        <p>
          <strong>{t.foot.free}</strong> {t.foot.decision}
        </p>
        <p>
          FiceCal {FICECAL_RELEASE} · {t.foot.source}: <a href="https://github.com/duksh/ficecal">github.com/duksh/ficecal</a>
        </p>
      </footer>
    </div>
  );
}

type HeadingRef = RefObject<HTMLHeadingElement | null>;

/* ---------- Home ---------- */

function Home({ t, lang, cur, start, headingRef, drop }: { t: Strings; lang: Lang; cur: Currency; start: (d: Door) => void; headingRef: HeadingRef; drop: ReactNode }) {
  const [tab, setTab] = useState<Door>('business');
  const [boardTab, setBoardTab] = useState<Door>('business');
  const bizEx = businessExample(cur);
  const cloudBill = convert(EXAMPLE_CLOUD_MUR.bill, 'MUR', cur);
  const cloudEx = evaluateCloud({ bill: cloudBill, cover: EXAMPLE_CLOUD_MUR.cover, traced: EXAMPLE_CLOUD_MUR.traced });
  const hand = convert(EXAMPLE_AI_MUR.hand, 'MUR', cur);
  const aiEx = evaluateAi({ task: 'support', tasksPerMonth: EXAMPLE_AI_MUR.volume, humanCostPerTask: hand, currency: cur });
  const m = (v: number) => fmtMoney(v, cur, lang);

  return (
    <>
      <section className="fd-hero" aria-labelledby="fd-title">
        <div>
          <p className="fd-kicker">{t.hero.kicker}</p>
          <h1 id="fd-title" ref={headingRef} tabIndex={-1}>{t.hero.title}</h1>
          <p className="fd-lead">{t.hero.lead}</p>
          <div className="fd-ctas">
            <button type="button" className="fd-btn fd-primary" onClick={() => start('business')}>{t.hero.bizCta}</button>
            <button type="button" className="fd-btn" onClick={() => start('cloud')}>{t.hero.cloudCta}</button>
            <button type="button" className="fd-btn" onClick={() => start('ai')}>{t.hero.aiCta}</button>
          </div>
          {drop}
          <p className="fd-promise">{t.hero.promise}</p>
          <ul className="fd-reassure">
            {t.hero.reassure.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
        <div className="fd-card fd-example" aria-labelledby="fd-ex-title">
          <h2 id="fd-ex-title">{t.example.title}</h2>
          <Tabs t={t} value={tab} onChange={setTab} label={t.example.title} />
          {tab === 'business' ? (
            <div role="tabpanel" aria-label={t.example.bizTab}>
              <p className="fd-muted">{t.example.bizCase(m(bizEx.inputs.fixed), m(bizEx.inputs.price), m(bizEx.result.costPerCustomer))}</p>
              <Badge kind="bad" label={t.biz.state[bizEx.result.state]} />
              <p className="fd-big">{t.example.bizBig(fmtNumber(bizEx.result.breakEven ?? 0, lang, 0))}</p>
              <p className="fd-muted">{t.example.bizSub} · {t.biz.months(fmtNumber(bizEx.result.months ?? 0, lang, 0))}</p>
            </div>
          ) : tab === 'cloud' ? (
            <div role="tabpanel" aria-label={t.example.cloudTab}>
              <p className="fd-muted">{t.example.cloudCase(m(cloudBill), fmtPct(EXAMPLE_CLOUD_MUR.cover, lang))}</p>
              <Badge kind={cloudEx.verdict === 'clear' ? 'warn' : cloudEx.verdict === 'some' ? 'info' : 'good'} label={t.verdict.cloud[cloudEx.verdict]} />
              <p className="fd-big">{m(cloudEx.saving.value)}</p>
              <p className="fd-muted">{t.verdict.kpi.saving} · {fmtPct(cloudEx.savingShare, lang, 1)}</p>
            </div>
          ) : (
            <div role="tabpanel" aria-label={t.example.aiTab}>
              <p className="fd-muted">{t.example.aiCase(fmtNumber(EXAMPLE_AI_MUR.volume, lang, 0), m(hand))}</p>
              <AiBadge t={t} verdict={aiEx.result.verdict} />
              <p className="fd-big">{m(aiEx.result.monthlySaving.value)}</p>
              <p className="fd-muted">{t.verdict.kpi.aiSaving}</p>
            </div>
          )}
          <p className="fd-small">{t.example.note}</p>
        </div>
      </section>

      <section className="fd-section" aria-labelledby="fd-board">
        <h2 id="fd-board">{t.board.title}</h2>
        <Tabs t={t} value={boardTab} onChange={setBoardTab} label={t.board.title} />
        <ol className="fd-questions" role="tabpanel">
          {t.board[boardTab === 'business' ? 'biz' : boardTab].map((q) => <li key={q}>{q}</li>)}
        </ol>
      </section>

      <section className="fd-section" aria-labelledby="fd-glass">
        <h2 id="fd-glass">{t.glass.title}</h2>
        <p className="fd-lead">{t.glass.lead}</p>
        <div className="fd-grid">
          {t.glass.cards.map(([h, p]) => (
            <div className="fd-card" key={h}>
              <h3>{h}</h3>
              <p>{p}</p>
            </div>
          ))}
        </div>
        <p className="fd-chips" aria-label={t.glass.cards[0]?.[0]}>
          {(['input', 'assumed', 'cited', 'bill', 'notMeasured'] as Evidence[]).map((e) => <Chip key={e} t={t} e={e} />)}
        </p>
      </section>

      <section className="fd-band" aria-labelledby="fd-end">
        <h2 id="fd-end">{t.endCta.title}</h2>
        <p>{t.endCta.lead}</p>
        <div className="fd-ctas">
          <button type="button" className="fd-btn fd-light" onClick={() => start('business')}>{t.hero.bizCta}</button>
          <button type="button" className="fd-btn fd-light" onClick={() => start('cloud')}>{t.hero.cloudCta}</button>
          <button type="button" className="fd-btn fd-light" onClick={() => start('ai')}>{t.hero.aiCta}</button>
        </div>
      </section>
    </>
  );
}

function Tabs({ t, value, onChange, label }: { t: Strings; value: Door; onChange: (d: Door) => void; label: string }) {
  const name: Record<Door, string> = { business: t.example.bizTab, cloud: t.example.cloudTab, ai: t.example.aiTab };
  return (
    <div role="tablist" aria-label={label} className="fd-tabs">
      {(['business', 'cloud', 'ai'] as Door[]).map((d) => (
        <button key={d} type="button" role="tab" aria-selected={value === d} onClick={() => onChange(d)}>
          {name[d]}
        </button>
      ))}
    </div>
  );
}

/* ---------- Drop a FOCUS bill ---------- */

function BillDrop({ t, onFile, onSample, note }: { t: Strings; onFile: (f: File) => void; onSample: () => void; note: string | null }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`fd-drop${over ? ' fd-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
    >
      <p>
        <strong>{t.bill.title}</strong> <span className="fd-muted">{t.bill.lead}</span>
      </p>
      <div className="fd-drop-actions">
        <label className="fd-btn">
          {t.bill.choose}
          <input
            className="fd-sr"
            type="file"
            accept=".csv,.parquet,text/csv"
            aria-label={t.bill.choose}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFile(f);
              e.target.value = '';
            }}
          />
        </label>
        <button type="button" className="fd-btn" onClick={onSample}>{t.bill.sample}</button>
      </div>
      <p className="fd-small" role="status">{note ?? t.bill.private}</p>
    </div>
  );
}

/* ---------- Pick ---------- */

function Pick({ t, start, headingRef }: { t: Strings; start: (d: Door) => void; headingRef: HeadingRef }) {
  return (
    <section className="fd-section">
      <h1 ref={headingRef} tabIndex={-1}>{t.pick.title}</h1>
      <div className="fd-grid fd-two">
        {(['business', 'cloud', 'ai'] as Door[]).map((d) => (
          <button key={d} type="button" className={`fd-card fd-choice${d === 'business' ? ' fd-main-door' : ''}`} onClick={() => start(d)}>
            <strong>{t.pick[d === 'business' ? 'biz' : d][0]}</strong>
            <span>{t.pick[d === 'business' ? 'biz' : d][1]}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---------- Questions ---------- */

interface StepDef {
  key: string;
  text: readonly string[];
  field: ReactNode;
  valid: boolean;
}

function Stepper({ t, steps, step, setStep, done, back, headingRef, banner }: { t: Strings; steps: StepDef[]; banner?: ReactNode; step: number; setStep: (n: number) => void; done: () => void; back: () => void; headingRef: HeadingRef }) {
  const s = steps[step]!;
  const last = step === steps.length - 1;
  const [tried, setTried] = useState(false);
  const next = () => {
    if (!s.valid) return setTried(true);
    setTried(false);
    if (last) done();
    else setStep(step + 1);
  };
  return (
    <section className="fd-section fd-q">
      <p className="fd-kicker">{t.q.step(step + 1, steps.length)}</p>
      <progress max={steps.length} value={step + 1} aria-hidden="true" />
      {banner}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          next();
        }}
      >
        <h1 ref={headingRef} tabIndex={-1}>
          <label htmlFor={`fd-${s.key}`}>{s.text[0]}</label>
        </h1>
        <p className="fd-muted" id={`fd-${s.key}-hint`}>{s.text[1]}</p>
        {s.field}
        {tried && !s.valid && <p role="alert" className="fd-error">{t.q.invalid}</p>}
        <div className="fd-ctas">
          <button type="button" className="fd-btn" onClick={() => (step === 0 ? back() : setStep(step - 1))}>{t.q.back}</button>
          <button type="submit" className="fd-btn fd-primary">{last ? t.q.see : t.q.next}</button>
        </div>
      </form>
    </section>
  );
}

function NumberField({ id, value, onChange, min, max, suffix }: { id: string; value: string; onChange: (v: string) => void; min?: number; max?: number; suffix?: string }) {
  return (
    <div className="fd-field">
      <input id={`fd-${id}`} aria-describedby={`fd-${id}-hint`} type="number" inputMode="decimal" min={min} max={max} value={value} onChange={(e) => onChange(e.target.value)} />
      {suffix && <span aria-hidden="true">{suffix}</span>}
    </div>
  );
}

function CloudQuestions({ t, cur, form, setForm, drop, note, ...rest }: { t: Strings; cur: Currency; form: CloudForm; setForm: (f: CloudForm) => void; drop: ReactNode; note: string | null; step: number; setStep: (n: number) => void; done: () => void; back: () => void; headingRef: HeadingRef }) {
  const set = (k: 'bill' | 'cover' | 'traced' | 'customers') => (v: string) => setForm({ ...form, [k]: v });
  const fromBill = !!form.fromBill;
  const pctOk = (s: string) => num(s) >= 0 && num(s) <= 100;
  const steps: StepDef[] = [
    {
      key: 'bill',
      text: t.q.bill,
      field: (
        <>
          <NumberField id="bill" value={form.bill} onChange={set('bill')} min={0} suffix={cur} />
          {!fromBill && drop}
        </>
      ),
      valid: num(form.bill) > 0,
    },
    { key: 'cover', text: t.q.cover, field: <NumberField id="cover" value={form.cover} onChange={set('cover')} min={0} max={100} suffix="%" />, valid: pctOk(form.cover) },
    {
      key: 'traced',
      text: t.q.traced,
      field: (
        <>
          <NumberField id="traced" value={form.traced} onChange={set('traced')} min={0} max={100} suffix="%" />
          <label className="fd-optional">
            <span>{t.q.customers[0]}</span>
            <small className="fd-muted">{t.q.customers[1]}</small>
            <input type="number" min={1} value={form.customers} onChange={(e) => set('customers')(e.target.value)} />
          </label>
        </>
      ),
      valid: pctOk(form.traced) && (form.customers.trim() === '' || num(form.customers) > 0),
    },
  ];
  return <Stepper t={t} steps={steps} banner={fromBill && note ? <p className="fd-banner fd-good" role="status">{note}</p> : null} {...rest} />;
}

function AiQuestions({ t, cur, form, setForm, ...rest }: { t: Strings; cur: Currency; form: AiForm; setForm: (f: AiForm) => void; step: number; setStep: (n: number) => void; done: () => void; back: () => void; headingRef: HeadingRef }) {
  const steps: StepDef[] = [
    {
      key: 'task',
      text: t.q.task,
      field: (
        <select id="fd-task" aria-describedby="fd-task-hint" value={form.task} onChange={(e) => setForm({ ...form, task: e.target.value as TaskKind })}>
          {TASKS.map((k) => <option key={k} value={k}>{t.task[k]}</option>)}
        </select>
      ),
      valid: true,
    },
    { key: 'volume', text: t.q.volume, field: <NumberField id="volume" value={form.volume} onChange={(v) => setForm({ ...form, volume: v })} min={1} />, valid: num(form.volume) > 0 },
    { key: 'hand', text: t.q.hand, field: <NumberField id="hand" value={form.hand} onChange={(v) => setForm({ ...form, hand: v })} min={0} suffix={cur} />, valid: num(form.hand) >= 0 },
  ];
  return <Stepper t={t} steps={steps} {...rest} />;
}

/* ---------- Verdict ---------- */

function AiBadge({ t, verdict }: { t: Strings; verdict: AiCheck['result']['verdict'] }) {
  const kind = verdict === 'saves' ? 'good' : verdict === 'marginal' ? 'warn' : 'bad';
  return <Badge kind={kind} label={t.verdict.ai[verdict]} />;
}

interface VerdictProps {
  t: Strings;
  lang: Lang;
  cur: Currency;
  view: View;
  check: Check;
  cloud: CloudForm;
  ai: AiForm;
  start: (c: Check) => void;
  again: () => void;
  onePager: () => void;
  method: () => void;
  headingRef: HeadingRef;
}

/** The current answers, worked out once for the verdict and the one-pager. */
type Worked =
  | { check: 'cloud'; inputs: CloudInputs; result: CloudResult; shared: Shared }
  | { check: 'ai'; res: AiCheck; shared: Shared }
  | null;

function work(p: Pick<VerdictProps, 'check' | 'cloud' | 'ai' | 'cur' | 'lang'>): Worked {
  const { cur, lang } = p;
  if (p.check === 'cloud') {
    const inputs = cloudInputsOf(p.cloud);
    return inputs ? { check: 'cloud', inputs, result: evaluateCloud(inputs), shared: { check: 'cloud', cloud: inputs, cur, lang } } : null;
  }
  const volume = num(p.ai.volume);
  const hand = num(p.ai.hand);
  if (!(volume > 0 && hand >= 0)) return null;
  return {
    check: 'ai',
    res: evaluateAi({ task: p.ai.task, tasksPerMonth: volume, humanCostPerTask: hand, currency: cur }),
    shared: { check: 'ai', task: p.ai.task, volume, hand, cur, lang },
  };
}

function Verdict(p: VerdictProps) {
  const { t, lang, cur, check } = p;
  const w = work(p);
  const shared = w?.shared ?? null;
  const body = !w ? null : w.check === 'cloud' ? <CloudVerdict {...p} inputs={w.inputs} result={w.result} /> : <AiVerdict {...p} res={w.res} />;
  return (
    <section className="fd-section fd-verdict">
      <h1 ref={p.headingRef} tabIndex={-1}>{t.verdict.title}</h1>
      {body ?? <p role="alert" className="fd-error">{t.q.invalid}</p>}
      {cur !== 'USD' && check === 'ai' && <p className="fd-small">{t.verdict.fx(fmtNumber(PER_USD[cur], lang, 2), FX_AS_OF)} <Chip t={t} e="assumed" /></p>}
      {shared && <ShareBox t={t} shared={shared} />}
      <div className="fd-ctas">
        {w && <button type="button" className="fd-btn fd-primary" onClick={p.onePager}>{t.page.button}</button>}
        <button type="button" className="fd-btn" onClick={p.method}>{t.method.nav}</button>
        <button type="button" className="fd-btn" onClick={() => p.start(check === 'cloud' ? 'ai' : 'cloud')}>{t.verdict.other(check === 'cloud')}</button>
        <button type="button" className="fd-btn" onClick={p.again}>{t.verdict.again}</button>
        <a className="fd-btn" href={check === 'cloud' ? '#/focus' : '#/use-case'}>{t.verdict.fullCheck}</a>
      </div>
    </section>
  );
}

function CloudVerdict({ t, lang, cur, view, inputs, result }: VerdictProps & { inputs: CloudInputs; result: CloudResult }) {
  const m = (v: number) => fmtMoney(v, cur, lang);
  const kind = result.verdict === 'clear' ? 'warn' : result.verdict === 'some' ? 'info' : 'good';
  const steady = result.assumptions.find((a) => a.id === 'steady')!.value!;
  const target = result.assumptions.find((a) => a.id === 'target')!.value!;
  const d = result.assumptions.find((a) => a.id === 'discount')!.value!;
  const mf = inputs.measured;
  const billEv: Evidence = mf ? 'bill' : 'input';
  const coverEv: Evidence = mf?.coverMeasured ? 'bill' : 'input';
  return (
    <>
      {mf && <p className="fd-banner fd-good">{t.bill.banner(mf.months)}</p>}
      <Badge kind={kind} label={t.verdict.cloud[result.verdict]} />
      <p className="fd-lead">
        {result.saving.value > 0
          ? t.verdict.cloudSentence(m(result.saving.value), fmtPct(result.savingShare, lang, 1), m(result.saving.high))
          : t.verdict.cloudZero}
      </p>
      <div className="fd-kpis">
        <Kpi label={t.verdict.kpi.saving} value={m(result.saving.value)} />
        <Kpi label={t.verdict.kpi.share} value={fmtPct(result.savingShare, lang, 1)} />
        <Kpi label={t.verdict.kpi.owners} value={fmtPct(result.untraced, lang)} />
        {mf && <Kpi label={t.bill.unused} value={m(mf.unusedPerMonth)} />}
        {result.perCustomer && <Kpi label={t.verdict.kpi.perCustomer} value={t.verdict.perCustomer(m(result.perCustomer.now), m(result.perCustomer.after))} />}
      </div>
      <details className="fd-card fd-how" open={view === 'expert'}>
        <summary>{t.verdict.how}</summary>
        <p><code>{t.verdict.cloudFormula}</code></p>
        <p>
          <code>
            {m(inputs.bill)} × {fmtPct(steady, lang)} × ({fmtPct(target, lang)} − {fmtPct(Math.min(inputs.cover, target), lang)}) × {fmtPct(d, lang)} = {m(result.saving.value)}
          </code>
        </p>
        <p className="fd-small"><strong>{t.verdict.changesIf}</strong> {t.verdict.cloudChanges}</p>
      </details>
      <Assumptions t={t}>
        <li><Chip t={t} e={billEv} /> {mf ? t.bill.billLine(mf.months) : t.q.bill[0]} <strong>{m(inputs.bill)}</strong></li>
        <li><Chip t={t} e={coverEv} /> {mf?.coverMeasured ? t.bill.coverLine : t.q.cover[0]} <strong>{fmtPct(inputs.cover, lang)}</strong></li>
        {mf && mf.utilisation !== null && (
          <li><Chip t={t} e="bill" /> {t.bill.utilLine} <strong>{fmtPct(mf.utilisation, lang, 1)}</strong></li>
        )}
        <li><Chip t={t} e="input" /> {t.q.traced[0]} <strong>{fmtPct(inputs.traced, lang)}</strong></li>
        {result.assumptions.map((a) => (
          <li key={a.id}>
            <Chip t={t} e={a.evidence} /> {t.assumption[a.id]} {a.value !== null && <strong>{fmtPct(a.value, lang)}</strong>}{' '}
            {a.source && <a href={a.source}>{t.verdict.source}</a>}
          </li>
        ))}
      </Assumptions>
      {view === 'expert' && <Columns t={t} cols={CLOUD_COLUMNS} />}
      <NextSteps title={t.verdict.next} items={mf ? t.bill.next : t.verdict.cloudNext} />
    </>
  );
}

function AiVerdict({ t, lang, cur, view, res }: VerdictProps & { res: AiCheck }) {
  const { inputs, result } = res;
  const m = (v: number) => fmtMoney(v, cur, lang);
  const pay = result.paybackMonths.value;
  const payText = pay === null ? t.verdict.never : t.verdict.months(fmtNumber(pay, lang, 1));
  const preset = PRESETS[inputs.useCaseName as TaskKind];
  return (
    <>
      <AiBadge t={t} verdict={result.verdict} />
      <p className="fd-lead">
        {result.monthlySaving.value > 0
          ? t.verdict.aiSentence(m(result.monthlySaving.value), payText)
          : t.verdict.aiCosts(m(result.blendedCostPerTask.value), m(inputs.humanCostPerTask))}
      </p>
      <div className="fd-kpis">
        <Kpi label={t.verdict.kpi.perTask} value={m(result.blendedCostPerTask.value)} />
        <Kpi label={t.verdict.kpi.hand} value={m(inputs.humanCostPerTask)} />
        <Kpi label={t.verdict.kpi.aiSaving} value={m(result.monthlySaving.value)} />
        <Kpi label={t.verdict.kpi.payback} value={payText} />
      </div>
      <details className="fd-card fd-how" open={view === 'expert'}>
        <summary>{t.verdict.how}</summary>
        <p><code>{t.verdict.aiFormula}</code></p>
        <p>
          <code>
            {m(result.tokenCostPerTask)} ÷ {fmtPct(inputs.tokenShareOfTCA.value, lang)} = {m(result.tcaPerTask.value)} → {m(result.blendedCostPerTask.value)}
          </code>
        </p>
        <p className="fd-small"><strong>{t.verdict.changesIf}</strong> {t.verdict.aiChanges}</p>
      </details>
      <Assumptions t={t}>
        <li><Chip t={t} e="input" /> {t.q.task[0]} <strong>{t.task[inputs.useCaseName as TaskKind]}</strong></li>
        <li><Chip t={t} e="input" /> {t.q.volume[0]} <strong>{fmtNumber(inputs.tasksPerMonth, lang, 0)}</strong></li>
        <li><Chip t={t} e="input" /> {t.q.hand[0]} <strong>{m(inputs.humanCostPerTask)}</strong></li>
        <li><Chip t={t} e="assumed" /> {t.aiAssume.preset} <strong>{preset.callsPerTask} × {fmtNumber(preset.tokensPerCall.inputUncached + preset.tokensPerCall.cacheRead + preset.tokensPerCall.output + preset.tokensPerCall.reasoning, lang, 0)}</strong></li>
        <li><Chip t={t} e="assumed" /> {t.aiAssume.success} <strong>{fmtPct(inputs.successRate, lang)}</strong></li>
        <li><Chip t={t} e="assumed" /> {t.aiAssume.share} <strong>{fmtPct(inputs.tokenShareOfTCA.value, lang)} ({fmtPct(inputs.tokenShareOfTCA.low, lang)}–{fmtPct(inputs.tokenShareOfTCA.high, lang)})</strong></li>
        <li><Chip t={t} e="assumed" /> {t.aiAssume.prices} <strong>US$ {inputs.pricesUsd.inputPerM} / {inputs.pricesUsd.outputPerM}</strong></li>
        <li><Chip t={t} e="assumed" /> {t.aiAssume.setup} <strong>{m(inputs.setupCost)}</strong></li>
      </Assumptions>
      {view === 'expert' && <Columns t={t} cols={AI_COLUMNS} />}
      <NextSteps title={t.verdict.next} items={t.verdict.aiNext} />
    </>
  );
}

function Assumptions({ t, children }: { t: Strings; children: ReactNode }) {
  return (
    <div className="fd-card">
      <h2>{t.verdict.assumptions}</h2>
      <ul className="fd-assume">{children}</ul>
    </div>
  );
}

function Columns({ t, cols }: { t: Strings; cols: string[] }) {
  return (
    <div className="fd-card fd-expert">
      <h2>{t.verdict.expertTitle}</h2>
      <p>{cols.map((c) => <code key={c}>{c}</code>)}</p>
    </div>
  );
}

function NextSteps({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="fd-card">
      <h2>{title}</h2>
      <ol>{items.map((i) => <li key={i}>{i}</li>)}</ol>
    </div>
  );
}

/* ---------- One page for the board ---------- */

const STATUS_KIND: Record<CheckStatus, 'good' | 'info' | 'warn' | 'bad' | 'muted'> = {
  holds: 'good',
  partly: 'warn',
  fails: 'bad',
  notMeasured: 'muted',
  depends: 'info',
};
const STATUS_ICON: Record<CheckStatus, string> = { holds: '✓', partly: '!', fails: '✕', notMeasured: '–', depends: '?' };

function OnePager(p: VerdictProps) {
  const { t, lang, cur } = p;
  const w = work(p);
  const m = (v: number) => fmtMoney(v, cur, lang);
  const date = new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'long' }).format(new Date());
  if (!w) return <p role="alert" className="fd-error">{t.q.invalid}</p>;

  let badge: ReactNode;
  let sentence: string;
  let kpis: [string, string][];
  let checks: { label: string; c: BoardCheck<string> }[];
  let assumptions: [Evidence, string, string][];
  if (w.check === 'cloud') {
    const { inputs: i, result: r } = w;
    const kind = r.verdict === 'clear' ? 'warn' : r.verdict === 'some' ? 'info' : 'good';
    badge = <Badge kind={kind} label={t.verdict.cloud[r.verdict]} />;
    sentence = r.saving.value > 0 ? t.verdict.cloudSentence(m(r.saving.value), fmtPct(r.savingShare, lang, 1), m(r.saving.high)) : t.verdict.cloudZero;
    kpis = [
      [t.verdict.kpi.saving, m(r.saving.value)],
      [t.verdict.kpi.share, fmtPct(r.savingShare, lang, 1)],
      r.perCustomer ? [t.verdict.kpi.perCustomer, t.verdict.perCustomer(m(r.perCustomer.now), m(r.perCustomer.after))] : [t.verdict.kpi.owners, fmtPct(r.untraced, lang)],
    ];
    checks = cloudBoardChecks(i, r).map((c) => ({ label: t.page.cloud[c.id], c }));
    assumptions = [
      [i.measured ? 'bill' : 'input', t.q.bill[0]!, m(i.bill)],
      [i.measured?.coverMeasured ? 'bill' : 'input', t.q.cover[0]!, fmtPct(i.cover, lang)],
      ['assumed', t.assumption.steady, fmtPct(0.6, lang)],
      ['cited', t.assumption.discount, fmtPct(0.28, lang)],
      ['notMeasured', t.assumption.waste, ''],
    ];
  } else {
    const { inputs: i, result: r } = w.res;
    const pay = r.paybackMonths.value;
    const payText = pay === null ? t.verdict.never : t.verdict.months(fmtNumber(pay, lang, 1));
    badge = <AiBadge t={t} verdict={r.verdict} />;
    sentence = r.monthlySaving.value > 0 ? t.verdict.aiSentence(m(r.monthlySaving.value), payText) : t.verdict.aiCosts(m(r.blendedCostPerTask.value), m(i.humanCostPerTask));
    kpis = [
      [t.verdict.kpi.perTask, `${m(r.blendedCostPerTask.value)} / ${m(i.humanCostPerTask)}`],
      [t.verdict.kpi.aiSaving, m(r.monthlySaving.value)],
      [t.verdict.kpi.payback, payText],
    ];
    checks = aiBoardChecks(r).map((c) => ({ label: t.page.ai[c.id], c }));
    assumptions = [
      ['input', t.q.volume[0]!, fmtNumber(i.tasksPerMonth, lang, 0)],
      ['input', t.q.hand[0]!, m(i.humanCostPerTask)],
      ['assumed', t.aiAssume.success, fmtPct(i.successRate, lang)],
      ['assumed', t.aiAssume.share, `${fmtPct(i.tokenShareOfTCA.value, lang)} (${fmtPct(i.tokenShareOfTCA.low, lang)}–${fmtPct(i.tokenShareOfTCA.high, lang)})`],
      ['assumed', t.aiAssume.setup, m(i.setupCost)],
    ];
  }
  const showValue = (c: BoardCheck<string>) =>
    c.value === undefined ? '' : c.id === 'payback' ? t.verdict.months(fmtNumber(c.value, lang, 1)) : fmtPct(c.value, lang);

  return (
    <section className="fd-section">
      <div className="fd-ctas fd-noprint">
        <button type="button" className="fd-btn fd-primary" onClick={() => window.print()}>{t.page.print}</button>
        <button type="button" className="fd-btn" onClick={p.again}>{t.page.back}</button>
      </div>
      <article className="fd-sheet" aria-labelledby="fd-sheet-title">
        <header className="fd-sheet-head">
          <span className="fd-brandmark">FiceCal</span>
          <span className="fd-small">{date}</span>
        </header>
        <h1 id="fd-sheet-title" ref={p.headingRef} tabIndex={-1}>
          {t.page.title}: {w.check === 'cloud' ? t.pick.cloud[0] : t.pick.ai[0]}
        </h1>
        {w.check === 'cloud' && w.inputs.measured && <p className="fd-banner fd-good">{t.bill.banner(w.inputs.measured.months)}</p>}
        {badge}
        <p className="fd-lead">{sentence}</p>
        <div className="fd-kpis">{kpis.map(([l, v]) => <Kpi key={l} label={l} value={v} />)}</div>
        <h2>{t.page.checks}</h2>
        <table className="fd-checks">
          <tbody>
            {checks.map(({ label, c }) => (
              <tr key={c.id}>
                <th scope="row">{label}</th>
                <td>
                  <span className={`fd-pill fd-${STATUS_KIND[c.status]}`}>
                    <span aria-hidden="true">{STATUS_ICON[c.status]}</span> {t.page.status[c.status]}
                  </span>
                </td>
                <td className="fd-num">{showValue(c)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>{t.verdict.assumptions}</h2>
        <ul className="fd-assume">
          {assumptions.map(([e, l, v]) => (
            <li key={l}><Chip t={t} e={e} /> {l} {v && <strong>{v}</strong>}</li>
          ))}
        </ul>
        <p className="fd-small">{t.page.rules}</p>
        <p className="fd-small">
          {t.page.made(date)} {t.page.link}: <span className="fd-url">{shareUrl(w.shared)}</span>
        </p>
      </article>
    </section>
  );
}

/* ---------- How we calculate ---------- */

/** Evidence behind each AI step: presets and token share are assumed, success rate assumed, volume and hand cost yours, setup assumed. */
const AI_STEP_EVIDENCE: Evidence[][] = [['assumed'], ['assumed'], ['assumed', 'input'], ['input'], ['assumed']];

function Method({ t, lang, cur, headingRef }: { t: Strings; lang: Lang; cur: Currency; headingRef: HeadingRef }) {
  const m = (v: number) => fmtMoney(v, cur, lang);
  const bill = convert(EXAMPLE_CLOUD_MUR.bill, 'MUR', cur);
  const customers = 40_000;
  const cloudEx = evaluateCloud({ bill, cover: EXAMPLE_CLOUD_MUR.cover, traced: EXAMPLE_CLOUD_MUR.traced, customers });
  const ai = evaluateAi({ task: 'support', tasksPerMonth: EXAMPLE_AI_MUR.volume, humanCostPerTask: convert(EXAMPLE_AI_MUR.hand, 'MUR', cur), currency: cur });
  const r = ai.result;
  const pay = r.paybackMonths.value;
  const aiValues = [
    m(r.tokenCostPerTask),
    m(r.tcaPerTask.value),
    m(r.blendedCostPerTask.value),
    m(r.monthlySaving.value),
    pay === null ? t.verdict.never : t.verdict.months(fmtNumber(pay, lang, 1)),
  ];
  const bizEx = businessExample(cur);
  const cloudRows = t.method.cloudSteps({
    bill: m(bill),
    steady: m(cloudEx.steadyUsage),
    saving: m(cloudEx.saving.value),
    now: m(cloudEx.perCustomer!.now),
    after: m(cloudEx.perCustomer!.after),
    customers: fmtNumber(customers, lang, 0),
  });
  return (
    <section className="fd-section">
      <h1 ref={headingRef} tabIndex={-1}>{t.method.title}</h1>
      <p className="fd-lead">{t.method.lead}</p>

      <div className="fd-card">
        <h2>{t.method.labels}</h2>
        <dl className="fd-labels">
          {(['input', 'assumed', 'cited', 'bill', 'notMeasured'] as Evidence[]).map((e) => (
            <div key={e}>
              <dt><Chip t={t} e={e} /></dt>
              <dd>{t.method.labelText[e]}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="fd-card">
        <h2>{t.biz.title}</h2>
        <p className="fd-small">{t.method.example}: {t.example.bizCase(m(bizEx.inputs.fixed), m(bizEx.inputs.price), m(bizEx.result.costPerCustomer))}</p>
        <ol className="fd-ladder">
          <li><span>{t.biz.f1}</span><strong>{fmtNumber(bizEx.result.breakEven ?? 0, lang, 0)}</strong><span><Chip t={t} e="input" /></span></li>
          <li><span>{t.biz.f2}</span><strong>{t.biz.months(fmtNumber(bizEx.result.months ?? 0, lang, 0))}</strong><span><Chip t={t} e="input" /></span></li>
          <li><span>{t.biz.f3}</span><strong>{m(bizEx.result.cash ?? 0)}</strong><span><Chip t={t} e="input" /></span></li>
        </ol>
        <p className="fd-small">{t.biz.like}</p>
      </div>

      <div className="fd-card">
        <h2>{t.method.cloudTitle}</h2>
        <ol className="fd-ladder">
          {cloudRows.map(([label, value, ev]) => (
            <li key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
              <span>{ev.map((e) => <Chip key={e} t={t} e={e} />)}</span>
            </li>
          ))}
        </ol>
        <p className="fd-small">{t.method.cloudWhy}</p>
      </div>

      <div className="fd-card">
        <h2>{t.method.aiTitle}</h2>
        <p className="fd-small">{t.method.example}: {t.example.aiCase(fmtNumber(EXAMPLE_AI_MUR.volume, lang, 0), m(ai.inputs.humanCostPerTask))}</p>
        <ol className="fd-ladder">
          {t.method.aiSteps.map((label, k) => (
            <li key={label}>
              <span>{label}</span>
              <strong>{aiValues[k]}</strong>
              <span>{AI_STEP_EVIDENCE[k]!.map((e) => <Chip key={e} t={t} e={e} />)}</span>
            </li>
          ))}
        </ol>
        <p className="fd-small">{t.method.aiWhy}</p>
      </div>

      <div className="fd-card">
        <h2>{t.method.sources}</h2>
        <ul>
          {t.method.sourceList.map(([label, href]) => (
            <li key={href}><a href={href}>{label}</a></li>
          ))}
        </ul>
      </div>

      <div className="fd-band">
        <h2>{t.method.challenge}</h2>
        <p>{t.method.challengeText}</p>
        <div className="fd-ctas">
          <a className="fd-btn fd-light" href="https://github.com/duksh/ficecal/issues">{t.method.challengeLink}</a>
        </div>
      </div>
    </section>
  );
}

/* ---------- About ---------- */

function About({ t, headingRef }: { t: Strings; headingRef: HeadingRef }) {
  return (
    <section className="fd-section">
      <h1 ref={headingRef} tabIndex={-1}>{t.about.title}</h1>
      <p className="fd-lead">{t.about.lead}</p>
      <ol className="fd-grid fd-steps">
        {t.about.how.map(([h, p]) => (
          <li className="fd-card" key={h}>
            <h2>{h}</h2>
            <p>{p}</p>
          </li>
        ))}
      </ol>
      <div className="fd-card">
        <h2>{t.about.who[0]}</h2>
        <p>{t.about.who[1]}</p>
      </div>
      <h2>FAQ</h2>
      {t.about.faq.map(([q, a]) => (
        <details className="fd-card" key={q}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
    </section>
  );
}
