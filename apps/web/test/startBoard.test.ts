import { describe, it, expect } from 'vitest';
import { cloudBoardChecks, aiBoardChecks } from '../src/start/boardChecks';
import { evaluateCloud } from '../src/start/cloudCheck';
import { evaluateAi } from '../src/start/aiCheck';

const statuses = (cs: { id: string; status: string }[]) => Object.fromEntries(cs.map((c) => [c.id, c.status]));

describe('board checks', () => {
  it('cloud estimate: owners partly at 65%, cover fails at 25%, use and idle not measured, saving depends on assumptions', () => {
    const i = { bill: 2_000_000, cover: 0.25, traced: 0.65 };
    expect(statuses(cloudBoardChecks(i, evaluateCloud(i)))).toEqual({ owners: 'partly', committed: 'fails', used: 'notMeasured', idle: 'notMeasured', robust: 'depends' });
  });

  it('cloud measured: commitment use is judged from the bill', () => {
    const i = { bill: 1000, cover: 0.85, traced: 0.95, measured: { months: 2, unusedPerMonth: 5, utilisation: 0.96, coverMeasured: true } };
    expect(statuses(cloudBoardChecks(i, evaluateCloud(i)))).toEqual({ owners: 'holds', committed: 'holds', used: 'holds', idle: 'notMeasured', robust: 'partly' });
  });

  it('AI: the example saves, pays back inside a year, and success rate is not measured', () => {
    const r = evaluateAi({ task: 'support', tasksPerMonth: 20_000, humanCostPerTask: 95, currency: 'MUR' }).result;
    expect(statuses(aiBoardChecks(r))).toEqual({ cheaper: 'holds', payback: 'holds', robust: 'holds', quality: 'notMeasured' });
  });

  it('AI: no saving means no payback', () => {
    const r = evaluateAi({ task: 'drafting', tasksPerMonth: 100, humanCostPerTask: 0.01, currency: 'USD' }).result;
    expect(statuses(aiBoardChecks(r))).toMatchObject({ cheaper: 'fails', payback: 'fails' });
  });
});
