import { describe, it, expect } from 'vitest';
import { CsvParser, parseCsv } from '../src/csv';

describe('CSV reader', () => {
  it('handles quotes, doubled quotes, commas and line breaks inside values', () => {
    const text = '\uFEFFa,b,c\r\n1,"x, y","say ""hi"""\r\n2,"line1\nline2",\n';
    expect(parseCsv(text)).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['2', 'line1\nline2', ''],
    ]);
  });

  it('gives the same records whatever the chunk size', () => {
    const text = 'a,b\n"q""1","multi\r\nline"\r\n3,4';
    const whole = parseCsv(text);
    for (const size of [1, 2, 3, 7]) {
      const out: string[][] = [];
      const p = new CsvParser((r) => out.push(r));
      for (let i = 0; i < text.length; i += size) p.feed(text.slice(i, i + size));
      p.end();
      expect(out).toEqual(whole);
    }
  });

  it('skips blank lines and reports an unclosed quote', () => {
    expect(parseCsv('a\n\n1\n')).toEqual([['a'], ['1']]);
    expect(() => parseCsv('a\n"open')).toThrow(/quoted value/);
  });
});
