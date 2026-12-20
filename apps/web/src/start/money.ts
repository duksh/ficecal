/**
 * Currencies for the executive front door (#/start).
 *
 * Rates are rough "units per 1 US dollar" used ONLY to convert the example
 * figures and the AI price list (which is in USD). They are not live rates,
 * so the page labels them "Assumed" and shows the date they were set.
 */
export type Currency = 'MUR' | 'EUR' | 'USD' | 'GBP' | 'INR' | 'ZAR';
export type Lang = 'en' | 'fr';

export const CURRENCIES: Currency[] = ['MUR', 'EUR', 'USD', 'GBP', 'INR', 'ZAR'];

/** Units of each currency per 1 USD. Set 20 Dec 2026; approximate. */
export const PER_USD: Record<Currency, number> = { MUR: 46, EUR: 0.92, USD: 1, GBP: 0.79, INR: 85, ZAR: 18.2 };
export const FX_AS_OF = '2026-12-20';

const LOCALE: Record<Lang, Record<Currency, string>> = {
  en: { MUR: 'en-MU', EUR: 'en-IE', USD: 'en-US', GBP: 'en-GB', INR: 'en-IN', ZAR: 'en-ZA' },
  fr: { MUR: 'fr-MU', EUR: 'fr-FR', USD: 'fr-CA', GBP: 'fr-FR', INR: 'fr-FR', ZAR: 'fr-FR' },
};

export const localeFor = (lang: Lang, cur: Currency) => LOCALE[lang][cur];

/** Convert an amount between currencies through USD. */
export function convert(amount: number, from: Currency, to: Currency): number {
  return (amount / PER_USD[from]) * PER_USD[to];
}

/** Money with no decimals for big figures and two for small ones (cost per task). */
export function fmtMoney(value: number, cur: Currency, lang: Lang): string {
  const digits = Math.abs(value) < 100 ? 2 : 0;
  return new Intl.NumberFormat(localeFor(lang, cur), {
    style: 'currency',
    currency: cur,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function fmtPct(share: number, lang: Lang, digits = 0): string {
  return new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    style: 'percent',
    maximumFractionDigits: digits,
  }).format(share);
}

export function fmtNumber(value: number, lang: Lang, digits = 1): string {
  return new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { maximumFractionDigits: digits }).format(value);
}
