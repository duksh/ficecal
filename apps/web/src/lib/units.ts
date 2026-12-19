import { money } from './format';

const SCALE: Record<string, string> = { '1000': 'thousand', '1000000': 'million', '1000000000': 'billion' };

/** Reads FOCUS block units like "1000000 Tokens" as "million tokens"; other units are kept as they are. */
export function unitLabel(unit: string): string {
  const block = unit.match(/^(\d+) (.+)$/);
  return block && SCALE[block[1]!] ? `${SCALE[block[1]!]} ${block[2]!.toLowerCase()}` : unit;
}

const isIso = (c: string) => /^[A-Z]{3}$/.test(c);

/** Money for currency units; otherwise a quantity in that unit. */
export function amount(x: number | null, unit: string): string {
  if (x === null) return 'n/a';
  if (isIso(unit)) return money(x, unit);
  return `${x.toLocaleString('en-GB', { maximumFractionDigits: x < 100 ? 1 : 0 })} ${unitLabel(unit)}`;
}

/** A unit price with enough decimals to show small rates (0.0765), in a national or consumption currency. */
export function unitPrice(x: number | null, currency: string): string {
  if (x === null) return 'n/a';
  const s = x.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  return isIso(currency) ? `${currency} ${s}` : `${s} ${currency}`;
}
