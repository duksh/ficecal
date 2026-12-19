import type { FocusAnyReport } from '@ficecal/focus';

export const MAX_FILE_BYTES = 1024 * 1024 * 1024; // 1 GB: browsers struggle beyond this

/**
 * Analyse a FOCUS CSV or Parquet file inside this browser. Uses a Web Worker when available
 * (real browsers), otherwise runs in place (tests, very old browsers).
 */
export function analyseFile(file: File, onProgress?: (ratio: number) => void): Promise<FocusAnyReport> {
  if (!/\.(csv|parquet)$/i.test(file.name) && file.type !== 'text/csv') {
    return Promise.reject(new Error('Please choose a FOCUS file ending in .csv or .parquet.'));
  }
  if (file.size > MAX_FILE_BYTES) {
    return Promise.reject(new Error('This file is over 1 GB. Filter it to one or a few billing periods and try again.'));
  }
  if (typeof Worker !== 'undefined') {
    return new Promise((resolve, reject) => {
      const w = new Worker(new URL('../workers/focus.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ type: string; ratio?: number; report?: FocusAnyReport; message?: string }>) => {
        if (e.data.type === 'progress') onProgress?.(e.data.ratio ?? 0);
        else {
          w.terminate();
          if (e.data.type === 'done') resolve(e.data.report!);
          else reject(new Error(e.data.message));
        }
      };
      w.onerror = (e) => {
        w.terminate();
        reject(new Error(e.message || 'The file could not be read.'));
      };
      w.postMessage(file);
    });
  }
  // No worker (tests, very old browsers): load the reader on demand so the main bundle stays small.
  // Imported by module path, not from the package index that the page already uses, so the
  // bundler can split the readers and the rule model into their own chunk.
  return Promise.all([import('@ficecal/focus/src/parquet'), import('@ficecal/focus/src/analyse')]).then(([{ analyseFocusAny }, { analyseFocusAnyCsv }]) =>
    typeof file.stream === 'function' || /\.parquet$/i.test(file.name) ? analyseFocusAny(file, onProgress) : readAsText(file).then(analyseFocusAnyCsv),
  );
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsText(file);
  });
}
