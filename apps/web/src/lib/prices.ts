/**
 * Dated model price catalogue (packages/data/model-prices.json).
 * List prices per 1M tokens, copied from each provider's official page.
 */
import catalogue from '@ficecal/data/model-prices.json';
import { tokenCostPerTask } from '@ficecal/engine';
import { totalCalls, type UseCaseInputs } from './useCase';

export interface PriceEntry {
  provider: string;
  modelId: string | null;
  displayName: string;
  channel: string;
  currency: string;
  inputPerM: number;
  cacheReadPerM: number;
  cacheWritePerM: number | null;
  outputPerM: number;
  asOf: string;
  source: string;
  notes?: string;
}

export const PRICES: PriceEntry[] = catalogue.entries as PriceEntry[];
export const PRICES_NOT_INCLUDED: string = (catalogue as { notIncluded?: string }).notIncluded ?? '';
export const STALE_AFTER_DAYS = 60;

export const priceKey = (p: PriceEntry) => `${p.provider}|${p.displayName}`;

/** Whole days between asOf and today (UTC). */
export function ageInDays(asOf: string, today: Date = new Date()): number {
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.floor((t - Date.parse(`${asOf}T00:00:00Z`)) / 86_400_000);
}

export const isStale = (p: PriceEntry, today?: Date) => ageInDays(p.asOf, today) > STALE_AFTER_DAYS;

/** Token cost of one task on every catalogue model, with the same token mix, cheapest first (local currency). */
export function compareModels(i: UseCaseInputs): { entry: PriceEntry; perTask: number; perMonth: number }[] {
  return PRICES.filter((p) => p.currency === 'USD')
    .map((p) => {
      const usd = tokenCostPerTask({
        callsPerTask: totalCalls(i),
        routes: [{ share: 1, tokensPerCall: i.tokensPerCall, prices: { inputPerM: p.inputPerM, cacheReadPerM: p.cacheReadPerM, cacheWritePerM: p.cacheWritePerM ?? p.inputPerM, outputPerM: p.outputPerM } }],
      });
      const perTask = usd * i.fxRate;
      return { entry: p, perTask, perMonth: perTask * i.tasksPerMonth };
    })
    .sort((a, b) => a.perTask - b.perTask);
}
