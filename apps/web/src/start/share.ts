/**
 * Share links for #/start. The whole answer lives in the URL, so a link
 * sent to a colleague re-opens the same verdict and nothing is stored anywhere.
 *
 * Cloud: #/start?check=cloud&bill=2000000&cover=25&traced=65&customers=40000&cur=MUR&lang=en
 * AI:    #/start?check=ai&task=support&volume=20000&hand=95&cur=MUR&lang=fr
 */
import { CURRENCIES, type Currency, type Lang } from './money';
import { TASKS, type TaskKind } from './aiCheck';
import type { CloudInputs } from './cloudCheck';

export const SITE = 'https://duksh.github.io/ficecal/';

export type Shared =
  | { check: 'cloud'; cloud: CloudInputs; cur: Currency; lang: Lang }
  | { check: 'ai'; task: TaskKind; volume: number; hand: number; cur: Currency; lang: Lang };

const pct = (share: number) => String(Math.round(share * 1000) / 10);

export function toQuery(s: Shared): string {
  const q = new URLSearchParams({ check: s.check });
  if (s.check === 'cloud') {
    q.set('bill', String(s.cloud.bill));
    q.set('cover', pct(s.cloud.cover));
    q.set('traced', pct(s.cloud.traced));
    if (s.cloud.customers) q.set('customers', String(s.cloud.customers));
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
    return { check: 'cloud', cloud: { bill, cover, traced, ...(customers ? { customers } : {}) }, cur, lang };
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
