/// <reference lib="webworker" />
// Runs the FOCUS analysis off the main thread so big files don't freeze the page.
// The file never leaves this browser: there is no network code here.
import { analyseFocusAny } from '@ficecal/focus';

self.onmessage = async (e: MessageEvent<File>) => {
  const file = e.data;
  try {
    const report = await analyseFocusAny(file, (ratio) => self.postMessage({ type: 'progress', ratio }));
    self.postMessage({ type: 'done', report });
  } catch (err) {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
