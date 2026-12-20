/**
 * Business check for the executive front door: will my business make money, and when?
 *
 * This is FiceCal v1's original question, rebuilt on the v2 engine:
 *
 *   cost per customer v   = other cost + cloud per customer + AI per customer
 *   break-even customers  = fixed costs ÷ (price − v)      (engine breakEvenClients)
 *   profit today          = customers × (price − v) − fixed
 *   months to break-even  = first month k with customers × (1 + growth)^k ≥ break-even
 *   cash to get there     = sum of the monthly losses until then, plus any one-off setup
 *   price to break even   = cost per customer at today's customers (engine costPerClient)
 *
 * Example (café-style): fixed 300,000, price 1,000, v = 400 → 300,000 ÷ 600 = 500 customers.
 * With 300 customers today the loss is 120,000 a month; at 8% growth break-even comes in month 7.
 *
 * Cloud and AI feed v, so FinOps advice moves the break-even point:
 *  - a commitment moves part of cloud from the per-customer column to the fixed column (cheaper, but paid every month);
 *  - an AI helper swaps people cost per ticket for AI cost per ticket, and needs setup cash.
 */
import { breakEvenClients, costPerClient } from '@ficecal/engine';
import { DISCOUNT_1Y, STEADY_SHARE, TARGET_COVER } from './cloudCheck';
import { evaluateAi } from './aiCheck';
import { convert, type Currency } from './money';
import { EXAMPLE_INPUTS } from '../lib/useCase';

export interface BusinessInputs {
  /** Fixed monthly costs: rent, salaries, software, loans. */
  fixed: number;
  /** What one customer pays each month, on average. */
  price: number;
  /** Cost of one more customer apart from cloud and AI: staff time, materials, fees. */
  other: number;
  /** Cloud cost per customer each month. */
  cloud: number;
  /** AI cost per customer each month. */
  ai: number;
  /** Optional: customers today. Needed for "when" and "how much cash". */
  customers?: number;
  /** Optional: monthly customer growth as a share (0.08 = 8%). */
  growth?: number;
}

export type BusinessState = 'profit' | 'even' | 'loss' | 'never';

export interface BusinessResult {
  /** Cost per customer v = other + cloud + AI. */
  costPerCustomer: number;
  /** What each customer leaves to pay the fixed costs: price − v. */
  margin: number;
  /** Customers needed each month; null when each customer loses money. */
  breakEven: number | null;
  /** Profit (negative = loss) each month at today's customers; null without customers. */
  profitToday: number | null;
  state: BusinessState;
  /** Whole months until break-even: 0 = already there; null = not reachable at this growth. */
  months: number | null;
  /** Losses until break-even plus one-off setup; null when break-even is not reached. */
  cash: number | null;
  /** Price that would break even at today's customers; null without customers. */
  priceToday: number | null;
}

/** Months are counted up to 20 years; past that the answer is "not at this growth". */
export const MAX_MONTHS = 240;

export class BusinessInputError extends Error {
  constructor(public fields: (keyof BusinessInputs)[]) {
    super(`Check: ${fields.join(', ')}`);
  }
}

function validate(i: BusinessInputs) {
  const bad: (keyof BusinessInputs)[] = [];
  for (const k of ['fixed', 'price', 'other', 'cloud', 'ai'] as const) if (!(i[k] >= 0)) bad.push(k);
  if (i.customers !== undefined && !(i.customers >= 0)) bad.push('customers');
  if (i.growth !== undefined && !(i.growth >= 0 && i.growth <= 1)) bad.push('growth');
  if (bad.length) throw new BusinessInputError(bad);
}

export function evaluateBusiness(i: BusinessInputs, setup = 0): BusinessResult {
  validate(i);
  const v = i.other + i.cloud + i.ai;
  const margin = i.price - v;
  const model = { fixedMonthly: i.fixed, variablePerClient: v };
  const breakEven = margin > 0 ? (i.fixed === 0 ? 0 : breakEvenClients(i.price, model)) : null;
  const n0 = i.customers;
  const profitToday = n0 === undefined ? null : n0 * margin - i.fixed;
  const priceToday = n0 && n0 > 0 ? costPerClient(n0, model) : null;

  let state: BusinessState;
  if (breakEven === null) state = 'never';
  else if (profitToday === null) state = 'loss';
  else if (Math.abs(profitToday) <= Math.max(1, i.fixed * 0.01)) state = 'even';
  else state = profitToday > 0 ? 'profit' : 'loss';

  let months: number | null = null;
  let cash: number | null = null;
  if (breakEven !== null && n0 !== undefined && profitToday !== null) {
    if (profitToday >= 0) {
      months = 0;
      cash = setup;
    } else if (n0 > 0 && (i.growth ?? 0) > 0) {
      const g = i.growth!;
      let n = n0;
      let lost = 0;
      for (let k = 0; k <= MAX_MONTHS; k++) {
        const p = n * margin - i.fixed;
        if (p >= 0) {
          months = k;
          cash = lost + setup;
          break;
        }
        lost -= p;
        n *= 1 + g;
      }
    }
  }
  return { costPerCustomer: v, margin, breakEven, profitToday, state, months, cash, priceToday };
}

/* ---------- What-ifs: cloud and AI advice, as moves in the cost columns ---------- */

/**
 * Commit to steady cloud usage. Using the cloud check's own assumptions:
 * steady share 60% (Assumed), target cover 80% (Assumed), 1-year discount 28% (Cited).
 *
 *   committed per month C = cloud per customer × customers × 0.6 × 0.8
 *   fixed costs rise by C × (1 − 0.28)   (the commitment is paid every month)
 *   cloud per customer falls by C ÷ customers = 48% of cloud per customer
 *
 * Example: cloud 50 a customer, 300 customers → C = 7,200; fixed +5,184; cloud 50 → 26.
 * It costs more than it saves once usage falls below (1 − 0.28) = 72% of what was committed.
 */
export function commitWhatIf(i: BusinessInputs): { fixedAdd: number; cloudAfter: number; breakEvenUse: number } | null {
  if (!i.customers || !(i.cloud > 0)) return null;
  const share = STEADY_SHARE.value! * TARGET_COVER.value!;
  const committed = i.cloud * i.customers * share;
  const d = DISCOUNT_1Y.value!;
  return { fixedAdd: committed * (1 - d), cloudAfter: i.cloud * (1 - share), breakEvenUse: 1 - d };
}

/** Support tickets per customer each month for the AI what-if (Assumed). */
export const TICKETS_PER_CUSTOMER = 0.5;

/**
 * Let AI answer support tickets, using the AI check's support preset (the full check's own example):
 * each ticket costs the blended AI cost (AI, plus people fixing the failures) instead of the cost by hand.
 */
export function aiSupportWhatIf(cur: Currency, handPerTicket = convert(EXAMPLE_INPUTS.humanCostPerTask, 'MUR', cur)) {
  const res = evaluateAi({ task: 'support', tasksPerMonth: EXAMPLE_INPUTS.tasksPerMonth, humanCostPerTask: handPerTicket, currency: cur });
  const aiPerTicket = res.result.blendedCostPerTask.value;
  return {
    tickets: TICKETS_PER_CUSTOMER,
    handPerTicket,
    aiPerTicket,
    otherCut: TICKETS_PER_CUSTOMER * handPerTicket,
    aiAdd: TICKETS_PER_CUSTOMER * aiPerTicket,
    setup: res.inputs.setupCost,
  };
}

export interface WhatIfs {
  commit: boolean;
  aiSupport: boolean;
}

/** The inputs and setup after the chosen what-ifs. */
export function applyWhatIfs(i: BusinessInputs, w: WhatIfs, cur: Currency): { inputs: BusinessInputs; setup: number } {
  let next = { ...i };
  let setup = 0;
  if (w.commit) {
    const c = commitWhatIf(i);
    if (c) next = { ...next, fixed: next.fixed + c.fixedAdd, cloud: c.cloudAfter };
  }
  if (w.aiSupport) {
    const a = aiSupportWhatIf(cur);
    next = { ...next, other: Math.max(0, next.other - a.otherCut), ai: next.ai + a.aiAdd };
    setup += a.setup;
  }
  return { inputs: next, setup };
}
