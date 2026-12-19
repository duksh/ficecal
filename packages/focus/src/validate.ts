/**
 * FOCUS 1.5 conformance checks that can run in a browser on any export:
 *  1. Header: are the Mandatory columns there? Which others? Any unknown names?
 *  2. Rows: nulls where not allowed, number / date / JSON formats, allowed values.
 * This is a practical subset of the official requirements model, not a
 * certification. It states what it checked, so a user can judge.
 */
import { DATASETS, isCustomColumn, type FeatureLevel, type FocusColumn, type FocusDataset } from './spec';

export type Severity = 'error' | 'warning' | 'info';

export interface HeaderReport {
  columnCount: number;
  present: Record<FeatureLevel, string[]>;
  missing: Record<FeatureLevel, string[]>;
  custom: string[];
  unknown: { name: string; hint: string | null }[];
  duplicates: string[];
}

/** Column names from older FOCUS versions, with the successor to use. */
const LEGACY: Record<string, string> = {
  ProviderName: 'removed in FOCUS 1.4; use ServiceProviderName, HostProviderName or InvoiceIssuerName',
  PublisherName: 'removed in FOCUS 1.4; use ServiceProviderName or HostProviderName',
  ChargeType: 'pre-1.0 name; use ChargeCategory',
  UsageQuantity: 'pre-1.0 name; use ConsumedQuantity',
  UsageUnit: 'pre-1.0 name; use ConsumedUnit',
  Region: 'pre-1.0 name; use RegionId',
};

const levels = (): Record<FeatureLevel, string[]> => ({ Mandatory: [], Recommended: [], Conditional: [] });
const CU = DATASETS['cost-and-usage'];

export function checkHeader(header: string[], dataset: FocusDataset = CU): HeaderReport {
  const LOWER = new Map(dataset.columns.map((c) => [c.id.toLowerCase(), c.id]));
  const names = header.map((h) => h.trim());
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const n of names) {
    if (seen.has(n)) duplicates.push(n);
    seen.add(n);
  }
  const present = levels();
  const missing = levels();
  for (const c of dataset.columns) (seen.has(c.id) ? present : missing)[c.featureLevel].push(c.id);
  const custom = names.filter(isCustomColumn);
  const unknown = names
    .filter((n) => !dataset.byId.has(n) && !isCustomColumn(n))
    .map((name) => {
      const legacy = LEGACY[name];
      const cased = LOWER.get(name.toLowerCase());
      return {
        name,
        hint: legacy
          ? `Older FOCUS column: ${legacy}.`
          : cased
            ? `Did you mean ${cased}? FOCUS column names are case-sensitive.`
            : `Not a FOCUS 1.5 ${dataset.name} column. Provider-specific columns must start with "x_".`,
      };
    });
  return { columnCount: names.length, present, missing, custom, unknown, duplicates };
}

/* ---------------------------------------------------------------- rows -- */

export interface RowIssue {
  rule: string;
  column: string;
  severity: Severity;
  message: string;
  count: number;
  examples: { row: number; value: string }[];
}

// Unambiguous (no overlapping repetitions) so it runs in linear time on any input.
const NUMERIC = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE]-?\d+)?$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const CURRENCY = /^[A-Z]{3}$/;
const MAX_EXAMPLES = 5;

export const parseNumber = (v: string): number | null => (v === '' ? null : NUMERIC.test(v) ? Number(v) : NaN);

/** Validates rows one at a time; keeps counts and a few examples per rule. */
export class RowValidator {
  private issues = new Map<string, RowIssue>();
  private readonly cols: { index: number; col: FocusColumn }[];
  private readonly categoryIndex: number;
  private readonly currencyCategoryIndex: number;

  constructor(header: string[], dataset: FocusDataset = CU) {
    this.cols = header
      .map((h, index) => ({ index, col: dataset.byId.get(h.trim()) }))
      .filter((x): x is { index: number; col: FocusColumn } => !!x.col);
    this.categoryIndex = header.findIndex((h) => h.trim() === 'ServiceCategory');
    this.currencyCategoryIndex = header.findIndex((h) => h.trim() === 'PricingCurrencyCategory');
  }

  check(row: string[], rowNumber: number): void {
    for (const { index, col } of this.cols) {
      const v = row[index] ?? '';
      if (v === '') {
        if (!col.allowsNulls) this.add('not-null', col.id, 'error', `${col.id} must not be empty.`, rowNumber, v);
        continue;
      }
      switch (col.dataType) {
        case 'Decimal':
          if (!NUMERIC.test(v))
            this.add('numeric', col.id, 'error', `${col.id} must be a plain number (no currency symbols, commas or "+").`, rowNumber, v);
          break;
        case 'Date/Time':
          if (!DATETIME.test(v))
            this.add('datetime', col.id, 'error', `${col.id} must be ISO 8601 UTC, like 2025-01-01T00:00:00Z.`, rowNumber, v);
          break;
        case 'JSON':
          try {
            JSON.parse(v);
          } catch {
            this.add('json', col.id, 'error', `${col.id} must contain valid JSON.`, rowNumber, v);
          }
          break;
      }
      if (col.allowedValues && !col.allowedValues.includes(v))
        this.add('allowed-values', col.id, 'error', `${col.id} must be one of: ${col.allowedValues.join(', ')}.`, rowNumber, v);
      if (col.allowedValuesByCategory) {
        const cat = row[this.categoryIndex] ?? '';
        const allowed = col.allowedValuesByCategory[cat];
        if (allowed && !allowed.includes(v))
          this.add('allowed-values', col.id, 'error', `${col.id} is not a listed subcategory of its ServiceCategory.`, rowNumber, `${cat} / ${v}`);
      }
      // BillingCurrency is always a national currency. PricingCurrency may be a provider's
      // consumption currency (e.g. "Credit"), so it is held to ISO 4217 only when the row
      // says it is payable (FOCUS 1.5 CurrencyFormat, PricingCurrencyCategory).
      const national = col.id === 'BillingCurrency' || (col.id === 'PricingCurrency' && row[this.currencyCategoryIndex] === 'Payable');
      if (national && !CURRENCY.test(v))
        this.add('currency', col.id, 'error', `${col.id} must be a three-letter ISO 4217 code, like USD.`, rowNumber, v);
    }
  }

  /** Call when the number of cells differs from the header. */
  wrongWidth(rowNumber: number, got: number, expected: number) {
    this.add('row-width', '(row)', 'error', `Rows must have ${expected} values, like the header.`, rowNumber, `${got} values`);
  }

  result(): RowIssue[] {
    const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
    return [...this.issues.values()].sort((a, b) => order[a.severity] - order[b.severity] || b.count - a.count);
  }

  private add(rule: string, column: string, severity: Severity, message: string, row: number, value: string) {
    const key = `${rule}|${column}`;
    let i = this.issues.get(key);
    if (!i) this.issues.set(key, (i = { rule, column, severity, message, count: 0, examples: [] }));
    i.count++;
    if (i.examples.length < MAX_EXAMPLES) i.examples.push({ row, value: value.length > 80 ? value.slice(0, 77) + '…' : value });
  }
}
