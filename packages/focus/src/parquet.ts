/**
 * FOCUS from Apache Parquet, read in the browser with hyparquet (pure
 * JavaScript, MIT). Each row group is read in turn and its values are turned
 * into the same text a CSV export would hold, then fed to the same
 * FocusAnalyser, so CSV and Parquet give identical reports.
 */
import { parquetMetadataAsync, parquetRead, type AsyncBuffer } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { FocusDatasetRouter, analyseFocusAnyBlob, type FocusAnyReport } from './analyse';

/** Parquet files start and end with the 4 bytes "PAR1". */
export function looksLikeParquet(head: Uint8Array): boolean {
  return head.length >= 4 && head[0] === 0x50 && head[1] === 0x41 && head[2] === 0x52 && head[3] === 0x31;
}

/** Wrap a browser File/Blob so hyparquet can read only the byte ranges it needs. */
export function blobAsyncBuffer(blob: Blob): AsyncBuffer {
  return { byteLength: blob.size, slice: (start, end) => readBytes(blob.slice(start, end)) };
}

/** Blob → ArrayBuffer, with a FileReader fallback for older browsers and test DOMs. */
function readBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsArrayBuffer(blob);
  });
}

const jsonReplacer = (_k: string, v: unknown) => (typeof v === 'bigint' ? v.toString() : v);

/** One Parquet value → the text a FOCUS CSV would contain. */
export function toFocusText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  // FOCUS datetimes are ISO 8601 UTC; drop zero milliseconds to match typical exports.
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().replace('.000Z', 'Z');
  // Tags, SkuPriceDetails and other key-value columns may arrive as maps/structs.
  if (v instanceof Map) return JSON.stringify(Object.fromEntries(v), jsonReplacer);
  return JSON.stringify(v, jsonReplacer);
}

export async function analyseFocusParquet(file: AsyncBuffer, onProgress?: (ratio: number) => void): Promise<FocusAnyReport> {
  let metadata;
  try {
    metadata = await parquetMetadataAsync(file);
  } catch {
    throw new Error('This does not look like a valid Parquet file.');
  }
  // Top-level columns only (schema[0] is the root; nested children are skipped).
  const columns: string[] = [];
  const root = metadata.schema[0];
  let i = 1;
  for (let c = 0; c < (root?.num_children ?? 0); c++) {
    const el = metadata.schema[i];
    if (!el) break;
    columns.push(el.name);
    i = skipSubtree(metadata.schema, i);
  }
  const a = new FocusDatasetRouter();
  a.addRecord(columns);
  const total = Number(metadata.num_rows);
  let rowStart = 0;
  for (const rg of metadata.row_groups) {
    const rowEnd = rowStart + Number(rg.num_rows);
    await parquetRead({
      file,
      metadata,
      columns,
      rowStart,
      rowEnd,
      compressors,
      rowFormat: 'array',
      onComplete: (rows: unknown[][]) => {
        for (const r of rows) a.addRecord(r.map(toFocusText));
      },
    });
    rowStart = rowEnd;
    onProgress?.(total ? Math.min(1, rowStart / total) : 1);
  }
  return a.finish();
}

function skipSubtree(schema: { num_children?: number }[], index: number): number {
  const n = schema[index]?.num_children ?? 0;
  let next = index + 1;
  for (let k = 0; k < n; k++) next = skipSubtree(schema, next);
  return next;
}

/** CSV or Parquet, decided by the file's first bytes rather than its name. */
export async function analyseFocusAny(blob: Blob, onProgress?: (ratio: number) => void): Promise<FocusAnyReport> {
  const head = new Uint8Array(await readBytes(blob.slice(0, 4)));
  if (looksLikeParquet(head)) return analyseFocusParquet(blobAsyncBuffer(blob), onProgress);
  return analyseFocusAnyBlob(blob, (chars) => onProgress?.(Math.min(1, chars / (blob.size || 1))));
}
