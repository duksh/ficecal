import { describe, it, expect } from 'vitest';
import { tornado, monteCarlo } from '@ficecal/engine';
import { investmentStudy, useCaseStudy } from '../src/lib/lab';

describe('Model Lab studies', () => {
  it('investment B: base ROI equals Table 2 (80%) and realisation is not its top driver', () => {
    const s = investmentStudy('b');
    const t = tornado(s.inputs, s.params, s.metric);
    expect(Math.round(t.base * 100)).toBe(80);
    expect(t.bars[0]!.id).not.toBe('realisation');
  });

  it('investment A: realisation is the top driver', () => {
    const s = investmentStudy('a');
    expect(tornado(s.inputs, s.params, s.metric).bars[0]!.id).toBe('realisation');
  });

  it('use case: Monte Carlo is reproducible and finite', () => {
    const s = useCaseStudy();
    const a = monteCarlo(s.inputs, s.params, s.metric, { runs: 300, seed: 3 });
    const b = monteCarlo(s.inputs, s.params, s.metric, { runs: 300, seed: 3 });
    expect(a.p50).toBe(b.p50);
    expect(a.runs).toBe(300);
  });
});
