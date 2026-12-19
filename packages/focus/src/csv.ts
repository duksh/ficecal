/**
 * Streaming RFC 4180 CSV parser. Feed it text chunks of any size (for example
 * from File.stream()); it emits one string[] per record. Handles quoted fields,
 * doubled quotes, commas and line breaks inside quotes, CRLF and a UTF-8 BOM.
 */
export class CsvParser {
  private field = '';
  private record: string[] = [];
  private inQuotes = false;
  private quotePending = false; // saw a quote inside quotes; next char decides
  private started = false;
  private lastWasCR = false;

  constructor(private readonly onRecord: (record: string[]) => void) {}

  feed(chunk: string): void {
    let i = 0;
    if (!this.started) {
      this.started = true;
      if (chunk.charCodeAt(0) === 0xfeff) i = 1;
    }
    for (; i < chunk.length; i++) {
      const ch = chunk[i]!;
      if (this.quotePending) {
        this.quotePending = false;
        if (ch === '"') {
          this.field += '"';
          continue;
        }
        this.inQuotes = false; // closing quote; fall through to handle ch
      }
      if (this.inQuotes) {
        if (ch === '"') this.quotePending = true;
        else this.field += ch;
        continue;
      }
      if (this.lastWasCR) {
        this.lastWasCR = false;
        if (ch === '\n') continue;
      }
      if (ch === '"' && this.field === '') this.inQuotes = true;
      else if (ch === ',') this.endField();
      else if (ch === '\n') this.endRecord();
      else if (ch === '\r') {
        this.endRecord();
        this.lastWasCR = true;
      } else this.field += ch;
    }
  }

  /** Call once after the last chunk. */
  end(): void {
    if (this.quotePending) {
      this.quotePending = false;
      this.inQuotes = false;
    }
    if (this.inQuotes) throw new Error('The file ends inside a quoted value (an opening " has no closing ").');
    if (this.field !== '' || this.record.length > 0) this.endRecord();
  }

  private endField() {
    this.record.push(this.field);
    this.field = '';
  }

  private endRecord() {
    this.endField();
    const r = this.record;
    this.record = [];
    if (r.length === 1 && r[0] === '') return; // blank line
    this.onRecord(r);
  }
}

export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  const p = new CsvParser((r) => out.push(r));
  p.feed(text);
  p.end();
  return out;
}
