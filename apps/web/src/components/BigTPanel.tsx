import { BIG_T_LADDER } from '@ficecal/engine';
import { NumberField } from './NumberField';
import { BarList } from './BarList';
import { DEFAULT_DEMAND, type DemandSettings, type UseCaseInputs, type UseCaseResult } from '../lib/useCase';
import { money } from '../lib/format';

interface Props {
  inputs: UseCaseInputs;
  r: UseCaseResult;
  onDemand: (d: DemandSettings) => void;
}

/** Big-T class of the workload and how its AI bill grows month by month. */
export function BigTPanel({ inputs, r, onDemand }: Props) {
  const d = inputs.demand ?? DEFAULT_DEMAND;
  const c = inputs.currency;
  const first = r.demand[0];
  const last = r.demand[r.demand.length - 1];
  if (!first || !last) return null;
  const total = r.demand.reduce((s, m) => s + m.totalAiCost, 0);
  const growth = first.totalAiCost > 0 ? last.totalAiCost / first.totalAiCost : null;
  const shown = r.demand.filter((m) => m.month === 1 || m.month === last.month || m.month % Math.max(1, Math.round(last.month / 6)) === 0);
  const risky = r.bigT === 'T(∞)' || r.bigT === 'T(n·k·a)';

  return (
    <section className="panel" aria-labelledby="bigt-title">
      <h2 id="bigt-title">How will the AI bill grow? (Big-T)</h2>
      <p>
        This workload is <strong className={risky ? 'bigt-class warn' : 'bigt-class'}>{r.bigT}</strong>: {r.totalCalls} model call
        {r.totalCalls === 1 ? '' : 's'} per task
        {(inputs.agentDepth ?? 1) > 1 && <> ({inputs.callsPerTask} per agent × {inputs.agentDepth} levels of agents)</>}.
      </p>
      <ol className="bigt-ladder" aria-label="Big-T ladder, cheapest growth first">
        {BIG_T_LADDER.map((rung) => (
          <li key={rung.cls} className={rung.cls === r.bigT ? 'current' : undefined} aria-current={rung.cls === r.bigT ? 'true' : undefined}>
            <span className="bigt-cls">{rung.cls}</span> <strong>{rung.name}.</strong> {rung.meaning} <em>Fix: {rung.fix}</em>
          </li>
        ))}
      </ol>
      <p className="note">
        n = tasks, k = model calls per task, a = agent depth. Moving down a rung (for example from T(n·k) to T(n)) changes how fast cost grows;
        a cheaper model only makes the same rung cheaper. In the Foundation's worked example the same summary of ten papers cost $3.04 as one long
        chat and $0.09 as a bounded template, about 34 times less.
      </p>

      <h3>Growth forecast</h3>
      <div className="bigt-inputs">
        <NumberField label="Usage growth per month" percent value={d.growthPerMonth} min={-99} step={1} evidence="assumed"
          onChange={(v) => onDemand({ ...d, growthPerMonth: v })} hint="More users, more tasks per user. Pilots often grow fast once trusted." />
        <NumberField label="Token price change per month" percent value={d.priceChangePerMonth} min={-99} step={0.5} evidence="assumed"
          onChange={(v) => onDemand({ ...d, priceChangePerMonth: v })} hint="Negative = prices fall. Use 0% if unsure." />
        <NumberField label="Rebound when tokens get cheaper" value={d.reboundElasticity} min={0} step={0.1} evidence="assumed"
          onChange={(v) => onDemand({ ...d, reboundElasticity: v })}
          hint="Jevons effect. 0 = none; 1 = cheaper tokens are fully used up by more use, so token spend stays flat; above 1 = spend rises as prices fall." />
        <NumberField label="Months to forecast" value={d.months} min={1} max={120} step={1}
          onChange={(v) => onDemand({ ...d, months: Math.round(v) })} />
      </div>
      <BarList title={`Total AI cost per month (${c})`} currency={c} items={shown.map((m) => ({ name: `Month ${m.month}`, value: m.totalAiCost }))} />
      <p>
        Over {last.month} months the total AI cost is <strong>{money(total, c)}</strong>. Month {last.month} costs{' '}
        <strong>{money(last.totalAiCost, c)}</strong>
        {growth !== null && <>, {growth.toFixed(1)} times month 1</>}, of which tokens are {money(last.tokenSpend, c)}.
      </p>
      {r.bigT === 'T(∞)' && (
        <p className="warn" role="status">
          No hard stop with sub-agents: this forecast assumes every task ends normally. One stuck task can loop without limit. Add a cap on steps
          and spend per task.
        </p>
      )}
      <details className="why">
        <summary>Why? How the forecast works</summary>
        <ul>
          <li><strong>Tasks in month m</strong> = tasks now × (1 + growth)<sup>m−1</sup> × price factor<sup>−rebound</sup>.</li>
          <li><strong>Price factor</strong> = (1 + token price change)<sup>m−1</sup>. <strong>Token spend</strong> = tasks × token cost per task × price factor.</li>
          <li><strong>Total AI cost</strong> = token spend + tasks × the non-token cost per task (held fixed; it does not get cheaper with tokens).</li>
        </ul>
        <p>
          Source: Neff, D. (2026), <em>Big-T Notation: A Framework for Token Efficiency</em>, Tokenomics Foundation (provisional). Big-T is a
          shared vocabulary, not a formal model; the class rule and the forecast are FiceCal's reading of it.
        </p>
      </details>
    </section>
  );
}
