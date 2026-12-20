/**
 * Cloud cost per customer, split by team or product, from the FOCUS Tags column.
 *
 * FOCUS 1.5 Tags holds a JSON object of key-value pairs on each row, for example
 * {"team":"app","product":"checkout"}. For the currency with the most spend:
 *
 *   monthly cost of a tag value = Σ BilledCost of rows carrying it ÷ billing months
 *   untagged                    = rows with no value for that key (the cost nobody owns)
 *   cost per customer           = monthly cost ÷ customers   (on the page)
 *
 * Example (FiceCal sample bill, 2 months, USD): team=app 3,782.43, team=data 967.50,
 * untagged 1,097.40 → per month 1,891.22 / 483.75 / 548.70; 18.8% of the bill has no team.
 *
 * Reads CSV here, in the page, so the frozen FOCUS package is unchanged. Parquet is not split yet.
 */
import { CsvParser } from '@ficecal/focus';

export interface TagGroup {
  /** The tag value, or null for rows without the key. */
  value: string | null;
  /** BilledCost per month. */
  perMonth: number;
  share: number;
}

export interface TagSplit {
  currency: string;
  months: number;
  rows: number;
  /** Tag keys found, most spend first. */
  keys: string[];
  /** Per key: its values, most spend first, untagged last. */
  groups: Record<string, TagGroup[]>;
  /** Total BilledCost per month in this currency. */
  perMonth: number;
}

export type TagSplitResult = { ok: true; split: TagSplit } | { ok: false; problem: 'columns' | 'empty' | 'noTags' };

/** Feed it records (header first); it keeps only totals, so large bills stay small in memory. */
export class TagSplitter {
  private idx: { billed: number; currency: number; period: number; tags: number } | null = null;
  private missing = false;
  private rows = 0;
  /** currency → { total, periods, key → value → cost } */
  private byCur = new Map<string, { total: number; periods: Set<string>; keys: Map<string, Map<string | null, number>>; tagged: Map<string, number> }>();

  addRecord(r: string[]) {
    if (!this.idx && !this.missing) {
      const at = (n: string) => r.indexOf(n);
      const i = { billed: at('BilledCost'), currency: at('BillingCurrency'), period: at('BillingPeriodStart'), tags: at('Tags') };
      if (i.billed < 0 || i.currency < 0 || i.period < 0 || i.tags < 0) this.missing = true;
      else this.idx = i;
      return;
    }
    if (!this.idx) return;
    const cost = Number(r[this.idx.billed]);
    if (!Number.isFinite(cost)) return;
    this.rows++;
    const cur = r[this.idx.currency] ?? '';
    let c = this.byCur.get(cur);
    if (!c) this.byCur.set(cur, (c = { total: 0, periods: new Set(), keys: new Map(), tagged: new Map() }));
    c.total += cost;
    c.periods.add((r[this.idx.period] ?? '').slice(0, 7));
    const tags = parseTags(r[this.idx.tags] ?? '');
    for (const [k, v] of Object.entries(tags)) {
      let m = c.keys.get(k);
      if (!m) c.keys.set(k, (m = new Map()));
      m.set(v, (m.get(v) ?? 0) + cost);
      c.tagged.set(k, (c.tagged.get(k) ?? 0) + cost);
    }
  }

  finish(): TagSplitResult {
    if (this.missing || !this.idx) return { ok: false, problem: 'columns' };
    const best = [...this.byCur.entries()].sort((a, b) => b[1].total - a[1].total)[0];
    if (!best || best[1].total <= 0) return { ok: false, problem: 'empty' };
    const [currency, c] = best;
    if (c.keys.size === 0) return { ok: false, problem: 'noTags' };
    const months = Math.max(1, c.periods.size);
    const groups: Record<string, TagGroup[]> = {};
    const keys = [...c.keys.keys()].sort((a, b) => (c.tagged.get(b) ?? 0) - (c.tagged.get(a) ?? 0));
    for (const k of keys) {
      const values = [...c.keys.get(k)!.entries()].sort((a, b) => b[1] - a[1]);
      const untagged = c.total - (c.tagged.get(k) ?? 0);
      const list: TagGroup[] = values.map(([value, cost]) => ({ value, perMonth: cost / months, share: cost / c.total }));
      if (untagged > 1e-9) list.push({ value: null, perMonth: untagged / months, share: untagged / c.total });
      groups[k] = list;
    }
    return { ok: true, split: { currency, months, rows: this.rows, keys, groups, perMonth: c.total / months } };
  }
}

/** Tags as JSON {"key":"value"}; values that are not text are written as JSON. Bad JSON counts as no tags. */
export function parseTags(text: string): Record<string, string> {
  const t = text.trim();
  if (!t) return {};
  try {
    const o = JSON.parse(t) as unknown;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (v === null || v === undefined || v === '') continue;
      out[k] = typeof v === 'string' ? v : JSON.stringify(v);
    }
    return out;
  } catch {
    return {};
  }
}

export function splitCsvText(text: string): TagSplitResult {
  const s = new TagSplitter();
  const p = new CsvParser((r) => s.addRecord(r));
  p.feed(text);
  p.end();
  return s.finish();
}
