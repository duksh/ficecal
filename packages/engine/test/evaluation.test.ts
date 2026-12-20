import { describe, it, expect } from 'vitest';
import { itemValidity, scaleValidityAverage, susScore, summarise, proportion } from '../src';

describe('content validity index (Yusoff 2019; Almanasreh, Moles & Chen 2019)', () => {
  it('reproduces the standard worked example: 6 experts, 5 agree → I-CVI .83, Pc .094, κ* .82 (excellent)', () => {
    const v = itemValidity([4, 4, 3, 3, 4, 2]);
    expect(v.n).toBe(6);
    expect(v.agree).toBe(5);
    expect(v.index).toBeCloseTo(0.833, 3);
    expect(v.chance).toBeCloseTo(0.094, 3);
    expect(v.kappa).toBeCloseTo(0.82, 2);
    expect(v.rating).toBe('excellent');
  });

  it('3 of 6 agreeing is poor even though half agree (chance agreement is high)', () => {
    const v = itemValidity([1, 2, 2, 3, 3, 4]);
    expect(v.index).toBe(0.5);
    expect(v.chance).toBeCloseTo(0.3125, 4);
    expect(v.kappa).toBeCloseTo(0.27, 2);
    expect(v.rating).toBe('poor');
  });

  it('leaves out "can\'t judge" (null) and rejects out-of-range ratings', () => {
    expect(itemValidity([4, null, 3]).n).toBe(2);
    expect(itemValidity([null]).index).toBeNull();
    expect(() => itemValidity([5])).toThrow(RangeError);
  });

  it('S-CVI/Ave is the mean of item indices', () => {
    expect(scaleValidityAverage([itemValidity([4, 4]), itemValidity([4, 1]), itemValidity([null])])).toBeCloseTo(0.75, 9);
  });
});

describe('System Usability Scale (Lewis 2018)', () => {
  it('scores the best and worst possible answers 100 and 0', () => {
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
    expect(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5])).toBe(0);
  });
  it('scores all-neutral answers 50, and a missing answer as no score', () => {
    expect(susScore(Array(10).fill(3))).toBe(50);
    expect(susScore([4, 2, 4, 2, 4, 2, 4, 2, 4, null])).toBeNull();
    expect(() => susScore([3, 3])).toThrow(RangeError);
  });
});

describe('summaries', () => {
  it('mean, sample SD, range; nulls ignored', () => {
    const s = summarise([2, 4, 4, 4, 5, 5, 7, 9, null]);
    expect(s).toMatchObject({ n: 8, mean: 5, min: 2, max: 9 });
    expect(s.sd).toBeCloseTo(2.138, 3);
    expect(summarise([null]).mean).toBeNull();
  });
  it('proportion of yes answers', () => {
    expect(proportion([true, false, true, null])).toEqual({ n: 3, yes: 2, share: 2 / 3 });
  });
});
