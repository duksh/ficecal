/**
 * Data-scale test of FiceCal's FOCUS Explorer pipeline (packages/focus):
 * the same code the browser runs in its Web Worker, fed larger and larger
 * Cost and Usage files built from FiceCal's own 31-row sample.
 *
 * Every copy of a sample row gets a unique ResourceId and InvoiceDetailId,
 * and rows are spread over 12 billing periods and 50 invoices per period,
 * so the analyser sees realistic cardinality rather than 31 repeated rows.
 *
 * Measures throughput, retained heap after the report is built, and the
 * size of the things the report keeps (token rows, price observations,
 * invoice and period totals).
 *
 * Run:  node --expose-gc node_modules/.bin/vite-node simulations/scale/focus-load.ts [rows ...]
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { FocusAnalyser, parseCsv } from '../../packages/focus/src/index';

const sample = parseCsv(readFileSync('apps/web/public/samples/focus-1.5-sample.csv', 'utf8'));
const header = sample[0]!;
const rows = sample.slice(1);
const col = (n: string) => header.indexOf(n);
const RES = col('ResourceId'), LINE = col('InvoiceDetailId'), INV = col('InvoiceId');
const BPS = col('BillingPeriodStart'), BPE = col('BillingPeriodEnd'), CPS = col('ChargePeriodStart'), CPE = col('ChargePeriodEnd');

const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const month = (i: number) => `2025-${String((i % 12) + 1).padStart(2, '0')}-01T00:00:00Z`;
const monthEnd = (i: number) => ((i % 12) + 1 === 12 ? '2026-01-01T00:00:00Z' : `2025-${String((i % 12) + 2).padStart(2, '0')}-01T00:00:00Z`);

function* chunks(n: number, chunkRows = 5_000): Generator<string> {
  yield header.map(esc).join(',') + '\n';
  let buf: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = [...rows[i % rows.length]!];
    const period = Math.floor((i / n) * 12);
    if (RES >= 0 && r[RES]) r[RES] = `${r[RES]}-${i}`;
    if (LINE >= 0) r[LINE] = `LINE-${i}`;
    if (INV >= 0 && r[INV]) r[INV] = `INV-${period}-${i % 50}`;
    // Keep rows that state their own periods consistent with the new period.
    if (BPS >= 0 && r[BPS]) { r[BPS] = month(period); r[BPE] = monthEnd(period); }
    if (CPS >= 0 && r[CPS]) { r[CPS] = month(period); r[CPE] = monthEnd(period); }
    buf.push(r.map(esc).join(','));
    if (buf.length === chunkRows) { yield buf.join('\n') + '\n'; buf = []; }
  }
  if (buf.length) yield buf.join('\n') + '\n';
}

const gc = (globalThis as { gc?: () => void }).gc;
const heap = () => { gc?.(); gc?.(); return process.memoryUsage().heapUsed; };

export interface LoadResult {
  rows: number; mb: number; seconds: number; rowsPerSecond: number; retainedHeapMb: number;
  tokenRows: number; priceObservations: number; invoices: number; periods: number; issues: number; conforms: boolean;
}

export function runLoad(n: number): LoadResult {
  const before = heap();
  const t0 = performance.now();
  const a = new FocusAnalyser();
  let chars = 0;
  for (const c of chunks(n)) { a.feed(c); chars += c.length; }
  const report = a.finish();
  const seconds = (performance.now() - t0) / 1000;
  const retained = heap() - before;
  const out: LoadResult = {
    rows: report.rowCount, mb: chars / 1e6, seconds, rowsPerSecond: report.rowCount / seconds,
    retainedHeapMb: retained / 1e6,
    tokenRows: report.tokens?.tokenRows ?? 0,
    priceObservations: report.priceObservations.length,
    invoices: report.billedByInvoice.length, periods: report.billedByPeriod.length,
    issues: report.issues.length, conforms: report.conforms,
  };
  // Keep the report alive until after the heap reading.
  if (report.rowCount < 0) console.log(report);
  return out;
}

const sizes = process.argv.slice(2).filter((x) => /^\d+$/.test(x)).map(Number);
const Ns = sizes.length ? sizes : [1_000, 10_000, 100_000, 500_000];
if (!gc) console.warn('Run with node --expose-gc for heap figures.');
const results: LoadResult[] = [];
for (const n of Ns) {
  const r = runLoad(n);
  results.push(r);
  console.log(`${String(r.rows).padStart(9)} rows  ${r.mb.toFixed(1).padStart(7)} MB text  ${r.seconds.toFixed(2).padStart(7)} s  ${Math.round(r.rowsPerSecond).toLocaleString('en').padStart(8)} rows/s  heap kept ${r.retainedHeapMb.toFixed(1).padStart(7)} MB  token rows ${r.tokenRows}  prices ${r.priceObservations}  invoices ${r.invoices}  periods ${r.periods}  issue kinds ${r.issues}`);
}
mkdirSync('simulations/results', { recursive: true });
writeFileSync('simulations/results/focus-load.json', JSON.stringify(results, null, 1));
console.log('wrote simulations/results/focus-load.json');
