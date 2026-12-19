export function money(value: number, currency: string, digits?: number): string {
  const d = digits ?? (Math.abs(value) < 10 ? 2 : 0);
  return `${currency} ${value.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}
export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const months = (m: number | null) => (m === null ? 'never' : m < 1 ? 'under 1 month' : `${Math.ceil(m)} months`);
