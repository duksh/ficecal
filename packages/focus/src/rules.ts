/**
 * Checks a FOCUS 1.5 file against the official requirements model
 * (specification/requirements_model, generated into spec/ by
 * scripts/gen-focus-rules.mjs). It streams: rows are checked one at a time and
 * only counts, a few examples and the distinct-count groups are kept.
 *
 * Semantics follow the FinOps Foundation's focus_validator (DuckDB SQL):
 * - Each rule has a Requirement (what must hold) and an optional row
 *   Condition (when it applies). Composite rules pass their Condition and
 *   their applicability gates down to the rules they contain.
 * - An empty CSV cell is null. A null value does not break a value comparison
 *   (SQL three-valued logic); null checks are explicit in the model.
 * - Applicability gates ("IncludesRegions", ...) are not decided here: every
 *   rule is run and carries its gates, and the user says which hold
 *   (see conformance.ts).
 * This is FiceCal's reading of the model, not a certification; the official
 * validator remains the reference.
 */
import model from './spec/requirements-model-1.5.json';
import currencyList from './spec/currency-codes.json';
import type { ConformanceReport, ConditionInfo, ModelDatasetId, RuleKeyword, RuleResult } from './conformance';

interface Expr {
  CheckFunction: string;
  ColumnName?: string;
  ColumnAName?: string;
  ColumnBName?: string;
  ResultColumnName?: string;
  Value?: string | number | null;
  Items?: Expr[];
  Path?: string;
  Pattern?: string;
  Comparator?: string;
  ExpectedCount?: number;
}
interface ModelRule {
  fn: string;
  entity: string;
  ref: string;
  kw: RuleKeyword;
  text: string;
  dynamic?: boolean;
  gate?: string[];
  children?: string[];
  req?: Expr;
  when?: Expr;
}
const RULES = model.rules as unknown as Record<string, ModelRule>;
const CONDITIONS = model.conditions as Record<string, string>;
const ROOTS = model.roots as Record<ModelDatasetId, string>;
const CURRENCIES = new Set(currencyList.codes);

export const REQUIREMENTS_MODEL_VERSION = '1.5';
export const REQUIREMENTS_MODEL_SOURCE = model.source;
export const REQUIREMENTS_MODEL_LICENSE = model.license;
export const REQUIREMENTS_MODEL_RULE_COUNT = Object.keys(RULES).length;

/**
 * Places where the model and the specification text disagree, found by
 * running the model on the specification's own examples. The rule is still
 * run as published; the note tells the reader why it may fail.
 */
const KNOWN_GAPS: Record<string, string> = {
  'CCT-ContractCommitmentFulfillmentInterval-C-003-M':
    'The requirements model lists "Semi-Annually", "Annually" and "Total Term"; the FOCUS column definition (since 1.4) and the official examples use "Semi-Annual", "Annual" and "Full Period". A failure on those three values is a known model error, not a problem in your file (reported as FOCUS_Spec issue #2927, an errata candidate).',
};

type Row = string[];
type Pred = (row: Row) => boolean;
const MAX_EXAMPLES = 3;
const MAX_GROUPS = 200_000;

/* ------------------------------------------------------------ values -- */

// Linear-time patterns (no nested or overlapping repetition).
const NUMERIC = /^-?(?:\d+|\d*\.\d+)(?:[eE]-?\d+)?$/;
const TYPE_DATETIME = /^\d{4}-[0-1]\d-[0-3]\dT[0-2]\d:[0-5]\d:[0-5]\dZ$/;
const FORMAT_DATETIME = /^\d{4}-[0-1]\d-[0-3]\dT[0-2]\d:[0-5]\d:[0-5]\dZ?$/;
const CURRENCY = /^[A-Z]{3}$/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

const isNum = (s: string) => NUMERIC.test(s.trim());
const num = (s: string) => Number(s.trim());

/** Equal the way DuckDB compares typed CSV columns: numbers by value, otherwise text. */
function same(a: string, b: string | number): boolean {
  if (typeof b === 'number') return isNum(a) && num(a) === b;
  if (a === b) return true;
  return isNum(a) && isNum(b) && num(a) === num(b);
}

function compare(a: string, b: string): number {
  if (isNum(a) && isNum(b)) return num(a) - num(b);
  const da = Date.parse(a);
  const db = Date.parse(b);
  if (!Number.isNaN(da) && !Number.isNaN(db)) return da - db;
  return a < b ? -1 : a > b ? 1 : 0;
}

/* -------------------------------------------------------------- units -- */

const TIME_SINGULAR = new Set(['Year', 'Month', 'Day', 'Hour', 'Minute', 'Second']);
const TIME_PLURAL = new Set(['Years', 'Months', 'Days', 'Hours', 'Minutes', 'Seconds']);
const WORD = /^[A-Za-z][A-Za-z0-9]*$/;

/** One or more words separated by whitespace ("Request", "API Request", "GB"). */
const isBaseUnit = (s: string) => s.length > 0 && s === s.trim() && s.split(/\s+/).every((w) => WORD.test(w));
const isPluralUnit = (s: string) => TIME_PLURAL.has(s) || (isBaseUnit(s) && s.endsWith('s'));
function isCompound(s: string): boolean {
  const parts = s.split('-');
  return parts.length === 2 && isBaseUnit(parts[0]!) && isPluralUnit(parts[1]!);
}
const isUnitOrCompound = (s: string) => isBaseUnit(s) || isCompound(s);

/**
 * FOCUS UnitFormat, as the official validator's five patterns: a unit,
 * "<unit>-<plural>", "<unit>/<time>", "<n> <unit>", "<unit>/<n> <time plural>".
 * Written as code, not one large regular expression, so it runs in linear time.
 */
export function isFocusUnit(s: string): boolean {
  if (isUnitOrCompound(s)) return true;
  const quantity = /^(\d+) (.+)$/.exec(s);
  if (quantity && isUnitOrCompound(quantity[2]!)) return true;
  const slash = s.split('/');
  if (slash.length !== 2 || !isUnitOrCompound(slash[0]!)) return false;
  const per = slash[1]!;
  if (TIME_SINGULAR.has(per)) return true;
  const interval = /^\d+ (\w+)$/.exec(per);
  return !!interval && TIME_PLURAL.has(interval[1]!);
}

/* ------------------------------------------------------------ compile -- */

/** JSON cells are parsed once per row, however many rules read them. */
class JsonCache {
  private row: Row | null = null;
  private values = new Map<number, unknown>();
  get(row: Row, i: number): unknown {
    if (row !== this.row) {
      this.row = row;
      this.values.clear();
    }
    if (!this.values.has(i)) {
      let v: unknown = INVALID;
      try {
        v = JSON.parse(row[i]!);
      } catch {
        /* stays INVALID */
      }
      this.values.set(i, v);
    }
    return this.values.get(i);
  }
}
const INVALID = Symbol('invalid JSON');

function columnsOf(e: Expr | undefined, out: Set<string>): Set<string> {
  if (!e) return out;
  for (const k of ['ColumnName', 'ColumnAName', 'ColumnBName', 'ResultColumnName'] as const) {
    const c = e[k];
    if (c) out.add(c);
  }
  for (const it of e.Items ?? []) columnsOf(it, out);
  return out;
}

function pathValue(v: unknown, path: string): unknown {
  if (v === INVALID || v === null || typeof v !== 'object') return undefined;
  let cur: unknown = v;
  for (const key of path.slice(2).split('.')) {
    if (cur === null || typeof cur !== 'object' || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

class Compiler {
  readonly json = new JsonCache();
  constructor(private readonly index: Map<string, number>) {}

  private get(col: string | undefined) {
    const i = this.index.get(col!)!;
    return (row: Row): string | null => {
      const v = row[i];
      return v === undefined || v === '' ? null : v;
    };
  }

  /** Functions FiceCal can run on rows. */
  static readonly ROW_FUNCTIONS = new Set([
    'AND', 'OR', 'CheckValue', 'CheckNotValue', 'CheckSameValue', 'ColumnByColumnEqualsColumnValue',
    'CheckGreaterOrEqualThanValue', 'CheckLessOrEqualThanValue', 'CheckColumnComparison', 'CheckStringEndsWith',
    'CheckRegexMatch', 'TypeString', 'FormatString', 'TypeDateTime', 'FormatDateTime', 'TypeDecimal',
    'FormatNumeric', 'TypeJSON', 'FormatJSON', 'FormatKeyValue', 'FormatCurrency', 'CheckNationalCurrency',
    'JSONCheckPathValue', 'FormatUnit',
  ]);

  /** First function in an expression that FiceCal does not run, if any. */
  static unsupported(e: Expr | undefined): string | null {
    if (!e) return null;
    if (!Compiler.ROW_FUNCTIONS.has(e.CheckFunction)) return e.CheckFunction;
    if (e.CheckFunction === 'JSONCheckPathValue' && !/^\$(\.\w+)+$/.test(e.Path ?? '')) return 'JSONCheckPathValue (array path)';
    if (e.CheckFunction === 'CheckColumnComparison' && !['>=', '>', '<=', '<', '=', '!='].includes(e.Comparator ?? '')) return 'CheckColumnComparison';
    for (const it of e.Items ?? []) {
      const u = Compiler.unsupported(it);
      if (u) return u;
    }
    return null;
  }

  /** True when the row breaks the requirement. */
  violates(e: Expr): Pred {
    const fn = e.CheckFunction;
    if (fn === 'AND') {
      const items = e.Items!.map((i) => this.violates(i));
      return (row) => items.some((p) => p(row));
    }
    if (fn === 'OR') {
      const items = e.Items!.map((i) => this.violates(i));
      return (row) => items.every((p) => p(row));
    }
    if (fn === 'CheckValue' || fn === 'CheckNotValue') {
      const g = this.get(e.ColumnName);
      const v = e.Value ?? null;
      if (fn === 'CheckValue') return v === null ? (row) => g(row) !== null : (row) => { const x = g(row); return x !== null && !same(x, v); };
      return v === null ? (row) => g(row) === null : (row) => { const x = g(row); return x !== null && same(x, v); };
    }
    if (fn === 'CheckSameValue') {
      const a = this.get(e.ColumnAName);
      const b = this.get(e.ColumnBName);
      return (row) => { const x = a(row); const y = b(row); return x !== null && y !== null && !same(x, y); };
    }
    if (fn === 'ColumnByColumnEqualsColumnValue') {
      const a = this.get(e.ColumnAName);
      const b = this.get(e.ColumnBName);
      const r = this.get(e.ResultColumnName);
      return (row) => {
        const x = a(row); const y = b(row); const z = r(row);
        if (x === null || y === null || z === null || !isNum(x) || !isNum(y) || !isNum(z)) return false;
        const want = num(z);
        return Math.abs(num(x) * num(y) - want) > 1e-9 * Math.max(Math.abs(want), 1);
      };
    }
    if (fn === 'CheckGreaterOrEqualThanValue' || fn === 'CheckLessOrEqualThanValue') {
      const g = this.get(e.ColumnName);
      const v = Number(e.Value);
      const ok = fn === 'CheckGreaterOrEqualThanValue' ? (x: number) => x >= v : (x: number) => x <= v;
      // A value that is not a number is reported by the column's type rule, not here.
      return (row) => { const x = g(row); return x !== null && isNum(x) && !ok(num(x)); };
    }
    if (fn === 'CheckColumnComparison') {
      const a = this.get(e.ColumnAName);
      const b = this.get(e.ColumnBName);
      const op = e.Comparator!;
      const ok = (c: number) =>
        op === '>=' ? c >= 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : op === '<' ? c < 0 : op === '=' ? c === 0 : c !== 0;
      return (row) => { const x = a(row); const y = b(row); return x !== null && y !== null && !ok(compare(x, y)); };
    }
    if (fn === 'JSONCheckPathValue') {
      const i = this.index.get(e.ColumnName!)!;
      const g = this.get(e.ColumnName);
      const v = e.Value ?? null;
      const path = e.Path!;
      return (row) => {
        if (g(row) === null) return false;
        const got = pathValue(this.json.get(row, i), path);
        if (got === undefined || got === null) return false;
        return v === null ? true : !(got === v || String(got) === String(v));
      };
    }
    // Single-column format and type checks: a null value never breaks them.
    const g = this.get(e.ColumnName);
    const test = this.valueTest(e);
    return (row) => { const x = g(row); return x !== null && !test(x, row); };
  }

  /** True when the row meets the expression (used for row Conditions). */
  holds(e: Expr): Pred {
    const fn = e.CheckFunction;
    if (fn === 'AND') {
      const items = e.Items!.map((i) => this.holds(i));
      return (row) => items.every((p) => p(row));
    }
    if (fn === 'OR') {
      const items = e.Items!.map((i) => this.holds(i));
      return (row) => items.some((p) => p(row));
    }
    if (fn === 'CheckValue') {
      const g = this.get(e.ColumnName);
      const v = e.Value ?? null;
      return v === null ? (row) => g(row) === null : (row) => { const x = g(row); return x !== null && same(x, v); };
    }
    if (fn === 'CheckNotValue') {
      const g = this.get(e.ColumnName);
      const v = e.Value ?? null;
      return v === null ? (row) => g(row) !== null : (row) => { const x = g(row); return x !== null && !same(x, v); };
    }
    // Every other check: it holds when the value is present and not in violation.
    const bad = this.violates(e);
    const cols = [...columnsOf(e, new Set())].map((c) => this.get(c));
    return (row) => cols.every((g) => g(row) !== null) && !bad(row);
  }

  private valueTest(e: Expr): (v: string, row: Row) => boolean {
    switch (e.CheckFunction) {
      case 'TypeString':
        return () => true;
      case 'FormatString':
        // Invalid UTF-8 bytes reach us as U+FFFD after decoding.
        return (v) => !LONE_SURROGATE.test(v) && !v.includes('\uFFFD');
      case 'TypeDateTime':
        return (v) => TYPE_DATETIME.test(v);
      case 'FormatDateTime':
        return (v) => FORMAT_DATETIME.test(v) && !Number.isNaN(Date.parse(v.endsWith('Z') ? v : v + 'Z'));
      case 'TypeDecimal':
        return (v) => v.trim() !== '' && Number.isFinite(Number(v.trim()));
      case 'FormatNumeric':
        return (v) => isNum(v);
      case 'TypeJSON':
      case 'FormatJSON':
      case 'FormatKeyValue': {
        const i = this.index.get(e.ColumnName!)!;
        return (_v, row) => this.json.get(row, i) !== INVALID;
      }
      case 'FormatCurrency':
        return (v) => CURRENCY.test(v);
      case 'CheckNationalCurrency':
        return (v) => CURRENCIES.has(v);
      case 'FormatUnit':
        return (v) => isFocusUnit(v);
      case 'CheckStringEndsWith': {
        const end = String(e.Value);
        return (v) => v.endsWith(end);
      }
      case 'CheckRegexMatch': {
        // The model's one pattern is anchored and has no nested repetition.
        const re = new RegExp(e.Pattern!);
        return (v) => re.test(v);
      }
      default:
        throw new Error(`unsupported check ${e.CheckFunction}`);
    }
  }
}

/* --------------------------------------------------------------- engine -- */

interface Leaf {
  id: string;
  rule: ModelRule;
  gate: string[];
  result: RuleResult;
  kind: 'row' | 'present' | 'distinct' | 'fixed';
  applies?: Pred;
  bad?: Pred;
  sample?: (row: Row) => string;
  distinct?: { a: (row: Row) => string | null; b: (row: Row) => string | null; n: number; groups: Map<string, Set<string>> | null };
}

/** Every rule under a root, parents before children. */
function* walk(id: string): Generator<[string, ModelRule]> {
  const rule = RULES[id];
  if (!rule) return;
  yield [id, rule];
  for (const c of rule.children ?? []) yield* walk(c);
}

/** Flatten the rule tree under a dataset root into leaves with inherited gates and conditions. */
function leavesOf(root: string): { id: string; rule: ModelRule; gate: string[]; when: Expr[] }[] {
  const out: { id: string; rule: ModelRule; gate: string[]; when: Expr[] }[] = [];
  const visit = (id: string, gate: string[], when: Expr[]) => {
    const rule = RULES[id];
    if (!rule) return;
    const g = [...new Set([...gate, ...(rule.gate ?? [])])];
    const w = rule.when ? [...when, rule.when] : when;
    if (rule.children) for (const c of rule.children) visit(c, g, w);
    else out.push({ id, rule, gate: g, when: w });
  };
  visit(root, [], []);
  return out;
}

export class RuleChecker {
  private readonly leaves: Leaf[] = [];
  private readonly rowLeaves: Leaf[] = [];
  private readonly distinctLeaves: Leaf[] = [];
  private readonly header: string[];
  private rows = 0;

  constructor(readonly dataset: ModelDatasetId, header: string[]) {
    this.header = header.map((h) => h.trim());
    const index = new Map<string, number>();
    this.header.forEach((h, i) => {
      if (!index.has(h)) index.set(h, i);
    });
    const compiler = new Compiler(index);

    for (const { id, rule, gate, when } of leavesOf(ROOTS[dataset])) {
      const result: RuleResult = {
        id,
        text: rule.text,
        keyword: rule.kw,
        ref: rule.ref,
        gate,
        status: 'pass',
        violations: 0,
        appliedRows: 0,
        examples: [],
      };
      if (KNOWN_GAPS[id]) result.note = KNOWN_GAPS[id];
      const leaf: Leaf = { id, rule, gate, result, kind: 'fixed' };
      this.leaves.push(leaf);

      if (rule.dynamic || !rule.req) {
        result.status = 'dynamic';
        continue;
      }
      if (rule.kw === 'MAY') {
        result.status = 'may';
        continue;
      }
      const req = rule.req;
      if (req.CheckFunction === 'ColumnPresent') {
        result.status = index.has(req.ColumnName!) ? 'pass' : 'fail';
        if (result.status === 'fail') {
          result.violations = 1;
          result.examples.push({ value: `${req.ColumnName} is not in the header` });
        }
        continue;
      }
      const needed = columnsOf(req, new Set());
      for (const w of when) columnsOf(w, needed);
      const missing = [...needed].filter((c) => !index.has(c));
      if (missing.length) {
        result.status = 'missing-column';
        result.note = `Needs ${missing.join(', ')}, which the file does not have.`;
        continue;
      }
      const unsupported = [req, ...when]
        .map((e) => (e.CheckFunction === 'CheckDistinctCount' && e === req ? null : Compiler.unsupported(e)))
        .find(Boolean);
      if (unsupported) {
        result.status = 'not-checked';
        result.note =
          unsupported === 'CheckJSONSchema'
            ? 'Checks a JSON object against its schema; FiceCal does not run JSON Schema checks.'
            : `FiceCal does not run ${unsupported} checks.`;
        continue;
      }
      const conds = when.map((w) => compiler.holds(w));
      leaf.applies = conds.length === 0 ? () => true : (row) => conds.every((c) => c(row));
      if (req.CheckFunction === 'CheckDistinctCount') {
        const ia = index.get(req.ColumnAName!)!;
        const ib = index.get(req.ColumnBName!)!;
        const cell = (i: number) => (row: Row) => (row[i] === undefined || row[i] === '' ? null : row[i]!);
        leaf.kind = 'distinct';
        leaf.distinct = { a: cell(ia), b: cell(ib), n: req.ExpectedCount ?? 1, groups: new Map() };
        this.distinctLeaves.push(leaf);
        continue;
      }
      leaf.kind = 'row';
      leaf.bad = compiler.violates(req);
      const first = [...columnsOf(req, new Set())].map((c) => index.get(c)!);
      leaf.sample = (row) => first.map((i) => row[i] || 'null').join(' / ');
      this.rowLeaves.push(leaf);
    }
  }

  /** Check one data row (1-based row number, header excluded). */
  check(row: Row, rowNumber: number) {
    this.rows++;
    for (const leaf of this.rowLeaves) {
      if (!leaf.applies!(row)) continue;
      const r = leaf.result;
      r.appliedRows++;
      if (leaf.bad!(row)) {
        r.violations++;
        if (r.examples.length < MAX_EXAMPLES) {
          const v = leaf.sample!(row);
          r.examples.push({ row: rowNumber, value: v.length > 80 ? v.slice(0, 77) + '…' : v });
        }
      }
    }
    for (const leaf of this.distinctLeaves) {
      const d = leaf.distinct!;
      if (!d.groups || !leaf.applies!(row)) continue;
      leaf.result.appliedRows++;
      const a = d.a(row) ?? '\u0000null';
      let set = d.groups.get(a);
      if (!set) {
        if (d.groups.size >= MAX_GROUPS) {
          d.groups = null;
          leaf.result.status = 'not-checked';
          leaf.result.note = `Too many distinct values to compare in the browser (over ${MAX_GROUPS.toLocaleString('en')}).`;
          continue;
        }
        d.groups.set(a, (set = new Set()));
      }
      const b = d.b(row);
      // Count up to one more than expected; that is enough to know it broke the rule.
      if (b !== null && set.size <= d.n) set.add(b);
    }
  }

  finish(): ConformanceReport {
    for (const leaf of this.leaves) {
      const r = leaf.result;
      if (leaf.kind === 'row') r.status = r.violations > 0 ? 'fail' : 'pass';
      if (leaf.kind === 'distinct' && leaf.distinct!.groups) {
        for (const [a, set] of leaf.distinct!.groups) {
          if (set.size === leaf.distinct!.n) continue;
          r.violations++;
          if (r.examples.length < MAX_EXAMPLES)
            r.examples.push({ value: `${a === '\u0000null' ? 'null' : a}: ${set.size > leaf.distinct!.n ? `more than ${leaf.distinct!.n}` : set.size} distinct` });
        }
        r.status = r.violations > 0 ? 'fail' : 'pass';
      }
    }
    return {
      dataset: this.dataset,
      modelVersion: REQUIREMENTS_MODEL_VERSION,
      source: REQUIREMENTS_MODEL_SOURCE,
      license: REQUIREMENTS_MODEL_LICENSE,
      rows: this.rows,
      results: this.leaves.map((l) => l.result),
      conditions: this.conditions(),
    };
  }

  /**
   * The applicability conditions this dataset's rules use, with evidence from
   * the file: a column whose presence rule or column rules are gated on the
   * condition. A gate on the dataset itself holds by definition.
   */
  private conditions(): ConditionInfo[] {
    const present = new Set(this.header);
    const evidence = new Map<string, Set<string>>();
    for (const l of this.leaves) for (const g of l.gate) if (!evidence.has(g)) evidence.set(g, new Set());
    const rootGate = RULES[ROOTS[this.dataset]]?.gate ?? [];
    for (const [, rule] of walk(ROOTS[this.dataset])) {
      if (!rule.gate) continue;
      const col = rule.req?.CheckFunction === 'ColumnPresent' ? rule.req.ColumnName : rule.entity === 'Column' ? rule.ref : undefined;
      if (col && present.has(col)) for (const g of rule.gate) evidence.get(g)?.add(col);
    }
    return [...evidence.entries()]
      .map(([id, cols]) => ({
        id,
        description: CONDITIONS[id] ?? '',
        evidence: [...cols].sort(),
        implied: rootGate.includes(id),
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }
}
