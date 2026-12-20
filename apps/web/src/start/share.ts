/**
 * Share links for #/start. The whole answer lives in the URL, so a link
 * sent to a colleague re-opens the same verdict and nothing is stored anywhere.
 *
 * Cloud: #/start?check=cloud&bill=2000000&cover=25&traced=65&customers=40000&cur=MUR&lang=en
 * Bill:  …&source=bill&months=2&unused=39.8&util=90.5 (figures read from a FOCUS file)
 * AI:    #/start?check=ai&task=support&volume=20000&hand=95&cur=MUR&lang=fr
 * Business: #/start?check=business&fixed=300000&price=1000&other=350&cloud=50&ai=0&customers=300&growth=8&commit=1&cur=MUR&lang=en
 */
import { CURRENCIES, type Currency, type Lang } from './money';
import { TASKS, type TaskKind } from './aiCheck';
import type { CloudInputs } from './cloudCheck';
import type { BusinessInputs, WhatIfs } from './businessCheck';

export const SITE = 'https://duksh.github.io/ficecal/';

export type Shared =
  | { check: 'cloud'; cloud: CloudInputs; cur: Currency; lang: Lang }
  | { check: 'ai'; task: TaskKind; volume: number; hand: number; cur: Currency; lang: Lang }
  | { check: 'business'; business: BusinessInputs; whatIfs: WhatIfs; cur: Currency; lang: Lang };

const BUSINESS_MONEY = ['fixed', 'price', 'other', 'cloud', 'ai'] as const;

const pct = (share: number) => String(Math.round(share * 1000) / 10);

export function toQuery(s: Shared): string {
  const q = new URLSearchParams({ check: s.check });
  if (s.check === 'cloud') {
    q.set('bill', String(s.cloud.bill));
    q.set('cover', pct(s.cloud.cover));
    q.set('traced', pct(s.cloud.traced));
    if (s.cloud.customers) q.set('customers', String(s.cloud.customers));
    const m = s.cloud.measured;
    if (m) {
      q.set('source', 'bill');
      q.set('months', String(m.months));
      q.set('unused', String(Math.round(m.unusedPerMonth * 100) / 100));
      if (m.utilisation !== null) q.set('util', pct(m.utilisation));
      if (!m.coverMeasured) q.set('cover_by', 'you');
    }
  } else if (s.check === 'business') {
    const b = s.business;
    for (const k of BUSINESS_MONEY) q.set(k, String(Math.round(b[k] * 100) / 100));
    if (b.customers !== undefined) q.set('customers', String(b.customers));
    if (b.growth !== undefined) q.set('growth', pct(b.growth));
    if (b.churn !== undefined) q.set('churn', pct(b.churn));
    if (b.cac !== undefined) q.set('cac', String(Math.round(b.cac * 100) / 100));
    if (s.whatIfs.commit) q.set('commit', '1');
    if (s.whatIfs.aiSupport) q.set('aisupport', '1');
  } else {
    q.set('task', s.task);
    q.set('volume', String(s.volume));
    q.set('hand', String(s.hand));
  }
  q.set('cur', s.cur);
  q.set('lang', s.lang);
  return q.toString();
}

export const shareUrl = (s: Shared, base = SITE) => `${base}#/start?${toQuery(s)}`;

const num = (v: string | null) => (v === null || v.trim() === '' ? NaN : Number(v));

/** Read a share link's query (the part after "#/start?"). Returns null when it is incomplete or out of range. */
export function fromQuery(query: string): Shared | null {
  const q = new URLSearchParams(query);
  const cur = (CURRENCIES as string[]).includes(q.get('cur') ?? '') ? (q.get('cur') as Currency) : 'MUR';
  const lang: Lang = q.get('lang') === 'fr' ? 'fr' : 'en';
  if (q.get('check') === 'cloud') {
    const bill = num(q.get('bill'));
    const cover = num(q.get('cover')) / 100;
    const traced = num(q.get('traced')) / 100;
    const customers = q.has('customers') ? num(q.get('customers')) : undefined;
    if (!(bill > 0) || !(cover >= 0 && cover <= 1) || !(traced >= 0 && traced <= 1)) return null;
    if (customers !== undefined && !(customers > 0)) return null;
    let measured: CloudInputs['measured'];
    if (q.get('source') === 'bill') {
      const months = num(q.get('months'));
      const unusedPerMonth = num(q.get('unused'));
      const util = q.has('util') ? num(q.get('util')) / 100 : null;
      if (!(months >= 1) || !(unusedPerMonth >= 0) || (util !== null && !(util >= 0 && util <= 1))) return null;
      measured = { months, unusedPerMonth, utilisation: util, coverMeasured: q.get('cover_by') !== 'you' };
    }
    return { check: 'cloud', cloud: { bill, cover, traced, ...(customers ? { customers } : {}), ...(measured ? { measured } : {}) }, cur, lang };
  }
  if (q.get('check') === 'business') {
    const vals = BUSINESS_MONEY.map((k) => num(q.get(k)));
    if (!vals.every((v) => v >= 0)) return null;
    const [fixed, price, other, cloud, ai] = vals as [number, number, number, number, number];
    const customers = q.has('customers') ? num(q.get('customers')) : undefined;
    const growth = q.has('growth') ? num(q.get('growth')) / 100 : undefined;
    if (customers !== undefined && !(customers >= 0)) return null;
    if (growth !== undefined && !(growth >= 0 && growth <= 1)) return null;
    const churn = q.has('churn') ? num(q.get('churn')) / 100 : undefined;
    const cac = q.has('cac') ? num(q.get('cac')) : undefined;
    if (churn !== undefined && !(churn >= 0 && churn <= 1)) return null;
    if (cac !== undefined && !(cac >= 0)) return null;
    const business: BusinessInputs = {
      fixed, price, other, cloud, ai,
      ...(customers !== undefined ? { customers } : {}),
      ...(growth !== undefined ? { growth } : {}),
      ...(churn !== undefined ? { churn } : {}),
      ...(cac !== undefined ? { cac } : {}),
    };
    return { check: 'business', business, whatIfs: { commit: q.get('commit') === '1', aiSupport: q.get('aisupport') === '1' }, cur, lang };
  }
  if (q.get('check') === 'ai') {
    const task = q.get('task') as TaskKind;
    const volume = num(q.get('volume'));
    const hand = num(q.get('hand'));
    if (!TASKS.includes(task) || !(volume > 0) || !(hand >= 0)) return null;
    return { check: 'ai', task, volume, hand, cur, lang };
  }
  return null;
}

/** The query part of a "#/start?…" hash, or "". */
export const queryFromHash = (hash: string) => {
  const i = hash.indexOf('?');
  return i >= 0 ? hash.slice(i + 1) : '';
};
