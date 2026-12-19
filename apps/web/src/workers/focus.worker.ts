/// <reference lib="webworker" />
// Runs the FOCUS analysis off the main thread so big files don't freeze the page.
// The file never leaves this browser: there is no network code here.
import { analyseFocusBlob } from '@ficecal/focus';

self.onmessage = async (e: MessageEvent<File>) => {
  const file = e.data;
  try {
    const report = await analyseFocusBlob(file, (chars) => self.postMessage({ type: 'progress', ratio: Math.min(1, chars / (file.size || 1)) }));
    self.postMessage({ type: 'done', report });
  } catch (err) {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
