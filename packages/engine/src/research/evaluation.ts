/**
 * Scoring for the Activity 3 expert evaluation (DBA proposal F15, RQ3, RQ5).
 *
 * Content validity (relevance and the other rubric criteria, 4-point scales):
 *   I-CVI   = share of experts rating 3 or 4 (Lynn, 1986, doi:10.1097/00006199-198611000-00017)
 *   S-CVI/Ave = mean of the I-CVIs (Polit & Beck, 2006, doi:10.1002/nur.20147)
 *   κ*      = (I-CVI − Pc) ÷ (1 − Pc), Pc = C(N, A) · 0.5^N, the chance agreement
 *             (Polit, Beck & Owen, 2007, doi:10.1002/nur.20199). Rated excellent ≥ 0.74,
 *             good 0.60–0.73, fair 0.40–0.59, poor < 0.40.
 * Usability:
 *   SUS     = 2.5 × Σ (odd: x − 1; even: 5 − x), 0–100 (Brooke, 1996, doi:10.1201/9781498710411-35).
 *             68 is about the average (Bangor, Kortum & Miller, 2008, doi:10.1080/10447310802205776).
 *   SEQ     = Single Ease Question, 1–7 after each task (Sauro & Dumas, 2009, doi:10.1145/1518701.1518946).
 * "Can't judge" answers are null and leave the item's N, rather than counting as disagreement.
 */

export type ValidityRating = 'excellent' | 'good' | 'fair' | 'poor';

export interface ItemValidity {
  /** Experts who rated the item (null answers excluded). */
  n: number;
  /** Experts who rated 3 or 4. */
  agree: number;
  /** I-CVI, or null when nobody rated the item. */
  index: number | null;
  /** Probability of that agreement by chance. */
  chance: number | null;
  /** Modified kappa κ*. */
  kappa: number | null;
  rating: ValidityRating | null;
}

function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** I-CVI and modified kappa for one item rated on a 4-point scale (1–4, or null for "can't judge"). */
export function itemValidity(ratings: (number | null)[]): ItemValidity {
  const given = ratings.filter((r): r is number => r !== null && Number.isFinite(r));
  for (const r of given) if (r < 1 || r > 4) throw new RangeError(`A 4-point rating must be 1 to 4, not ${r}.`);
  const n = given.length;
  if (n === 0) return { n: 0, agree: 0, index: null, chance: null, kappa: null, rating: null };
  const agree = given.filter((r) => r >= 3).length;
  const index = agree / n;
  const chance = choose(n, agree) * 0.5 ** n;
  const kappa = chance >= 1 ? index : (index - chance) / (1 - chance);
  const rating: ValidityRating = kappa >= 0.74 ? 'excellent' : kappa >= 0.6 ? 'good' : kappa >= 0.4 ? 'fair' : 'poor';
  return { n, agree, index, chance, kappa, rating };
}

/** S-CVI/Ave: the mean I-CVI over items that were rated. */
export function scaleValidityAverage(items: ItemValidity[]): number | null {
  const xs = items.map((i) => i.index).filter((x): x is number => x !== null);
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
}

/** System Usability Scale score (0–100) from ten answers on 1–5, item 1 first. Null if any answer is missing. */
export function susScore(answers: (number | null)[]): number | null {
  if (answers.length !== 10) throw new RangeError('The SUS has exactly ten items.');
  if (answers.some((a) => a === null)) return null;
  let sum = 0;
  answers.forEach((a, i) => {
    if (a! < 1 || a! > 5) throw new RangeError(`A SUS answer must be 1 to 5, not ${a}.`);
    sum += i % 2 === 0 ? a! - 1 : 5 - a!;
  });
  return sum * 2.5;
}

export interface Summary {
  n: number;
  mean: number | null;
  sd: number | null;
  min: number | null;
  max: number | null;
}

/** Mean, sample standard deviation, min and max, ignoring nulls. */
export function summarise(values: (number | null)[]): Summary {
  const xs = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const n = xs.length;
  if (!n) return { n, mean: null, sd: null, min: null, max: null };
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  const sd = n > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : null;
  return { n, mean, sd, min: Math.min(...xs), max: Math.max(...xs) };
}

/** Share of true answers among those given (null = no answer). */
export function proportion(answers: (boolean | null)[]): { n: number; yes: number; share: number | null } {
  const given = answers.filter((a): a is boolean => a !== null);
  const yes = given.filter(Boolean).length;
  return { n: given.length, yes, share: given.length ? yes / given.length : null };
}
