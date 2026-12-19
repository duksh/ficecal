import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parquetWriteBuffer } from 'hyparquet-writer';
import { analyseFocusAnyCsv as analyseFocusCsvAny, type FocusAnyReport, type FocusReport, analyseFocusCsv, analyseFocusParquet, analyseFocusAny, parseCsv, DATASETS, detectDataset, looksLikeParquet, toFocusText } from '../src';

const FIX = fileURLToPath(new URL('./fixtures/focus-spec-v1.5', import.meta.url));
const SAMPLE = fileURLToPath(new URL('../../../apps/web/public/samples/focus-1.5-sample.csv', import.meta.url));
const CC_SAMPLE = fileURLToPath(new URL('../../../apps/web/public/samples/focus-1.5-contract-commitment-sample.csv', import.meta.url));
const SP_SAMPLE = fileURLToPath(new URL('../../../apps/web/public/samples/focus-1.5-sku-price-sample.csv', import.meta.url));
const datasetOf = (path: string) => detectDataset(parseCsv(readFileSync(path, 'utf8').split('\n')[0]!)[0]!);

/** Turn a FOCUS CSV into a typed Parquet file, the way a warehouse export would. */
function csvToParquet(text: string, rowGroupSize = 4): ArrayBuffer {
  const [header, ...rows] = parseCsv(text) as [string[], ...string[][]];
  const ds = DATASETS[detectDataset(header)];
  return parquetWriteBuffer({
    rowGroupSize,
    columnData: header.map((name, c) => {
      const type = ds.byId.get(name)?.dataType ?? 'String';
      const raw = rows.map((r) => (r[c] === undefined || r[c] === '' ? null : r[c]!));
      if (type === 'Decimal') return { name, type: 'DOUBLE' as const, data: raw.map((v) => (v === null ? null : Number(v))) };
      if (type === 'Date/Time') return { name, type: 'TIMESTAMP' as const, data: raw.map((v) => (v === null ? null : new Date(v))) };
      if (type === 'JSON') return { name, type: 'JSON' as const, data: raw.map((v) => (v === null ? null : JSON.parse(v))) };
      return { name, type: 'STRING' as const, data: raw };
    }),
  });
}

function cu(r: FocusAnyReport): FocusReport {
  if (r.dataset !== 'cost-and-usage') throw new Error(`expected Cost and Usage, got ${r.dataset}`);
  return r;
}

const asBuffer = (ab: ArrayBuffer) => ({ byteLength: ab.byteLength, slice: (s: number, e?: number) => ab.slice(s, e) });

describe('FOCUS from Parquet', () => {
  const all = readdirSync(FIX).filter((f) => f.endsWith('.csv'));
  const files = [...all.map((f) => join(FIX, f)).filter((f) => datasetOf(f) === 'cost-and-usage'), SAMPLE];
  const ccFiles = [...all.map((f) => join(FIX, f)).filter((f) => datasetOf(f) === 'contract-commitment'), CC_SAMPLE];
  const spFiles = [...all.map((f) => join(FIX, f)).filter((f) => datasetOf(f) === 'sku-price'), SP_SAMPLE];

  it.each(files)('gives the same report as the CSV: %s', async (path) => {
    const text = readFileSync(path, 'utf8');
    const fromCsv = analyseFocusCsv(text);
    const progress: number[] = [];
    const fromParquet = cu(await analyseFocusParquet(asBuffer(csvToParquet(text)), (r) => progress.push(r)));
    expect(fromParquet.rowCount).toBe(fromCsv.rowCount);
    expect(fromParquet.header).toEqual(fromCsv.header);
    expect(fromParquet.conforms).toBe(fromCsv.conforms);
    expect(fromParquet.issues.map((i) => [i.rule, i.column, i.severity, i.count])).toEqual(fromCsv.issues.map((i) => [i.rule, i.column, i.severity, i.count]));
    expect(fromParquet.currencies.length).toBe(fromCsv.currencies.length);
    fromCsv.currencies.forEach((c, k) => {
      const p = fromParquet.currencies[k]!;
      expect(p.currency).toBe(c.currency);
      expect(p.totals.EffectiveCost).toBeCloseTo(c.totals.EffectiveCost, 9);
      expect(p.totals.BilledCost).toBeCloseTo(c.totals.BilledCost, 9);
    });
    expect(fromParquet.tokens?.tokens ?? null).toBe(fromCsv.tokens?.tokens ?? null);
    expect(fromParquet.tokens?.costByModel ?? null).toEqual(fromCsv.tokens?.costByModel ?? null);
    expect(progress.at(-1)).toBe(1);
  });

  it.each(ccFiles)('reads a Contract Commitment file from Parquet like the CSV: %s', async (path) => {
    const text = readFileSync(path, 'utf8');
    const a = analyseFocusCsvAny(text);
    const b = await analyseFocusParquet(asBuffer(csvToParquet(text, 2)));
    if (a.dataset !== 'contract-commitment' || b.dataset !== 'contract-commitment') throw new Error('wrong dataset');
    expect(b.conforms).toBe(a.conforms);
    expect(b.commitments).toEqual(a.commitments);
  });

  it.each(spFiles)('reads a SKU Price file from Parquet like the CSV: %s', async (path) => {
    const text = readFileSync(path, 'utf8');
    const a = analyseFocusCsvAny(text);
    const b = await analyseFocusParquet(asBuffer(csvToParquet(text, 5)));
    if (a.dataset !== 'sku-price' || b.dataset !== 'sku-price') throw new Error('wrong dataset');
    expect(b.conforms).toBe(a.conforms);
    expect(b.issues).toEqual(a.issues);
    expect(b.prices).toEqual(a.prices);
  });

  it('picks CSV or Parquet from the first bytes, not the file name', async () => {
    const text = readFileSync(SAMPLE, 'utf8');
    const pq = csvToParquet(text, 1000);
    expect(looksLikeParquet(new Uint8Array(pq.slice(0, 4)))).toBe(true);
    const a = await analyseFocusAny(new Blob([pq]));
    const b = await analyseFocusAny(new Blob([text]));
    expect(a.rowCount).toBe(b.rowCount);
  });

  it('rejects a file that is not Parquet with a clear message', async () => {
    await expect(analyseFocusParquet(asBuffer(new TextEncoder().encode('PAR1 not really').buffer as ArrayBuffer))).rejects.toThrow(/valid Parquet/);
  });

  it('converts typed values to FOCUS text', () => {
    expect(toFocusText(null)).toBe('');
    expect(toFocusText(new Date('2025-01-01T00:00:00Z'))).toBe('2025-01-01T00:00:00Z');
    expect(toFocusText(12n)).toBe('12');
    expect(toFocusText({ a: 1n })).toBe('{"a":"1"}');
    expect(toFocusText(new Map([['team', 'x']]))).toBe('{"team":"x"}');
  });
});
