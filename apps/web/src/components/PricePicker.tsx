import { useId } from 'react';
import { PRICES, PRICES_NOT_INCLUDED, STALE_AFTER_DAYS, ageInDays, compareModels, isStale, priceKey, type PriceEntry } from '../lib/prices';
import { totalCalls, type UseCaseInputs } from '../lib/useCase';
import { money } from '../lib/format';

interface Props {
  inputs: UseCaseInputs;
  onPick: (entry: PriceEntry | null) => void;
}

/** Fill token prices from the dated catalogue, and show the source and its age. */
export function PricePicker({ inputs, onPick }: Props) {
  const id = useId();
  const chosen = PRICES.find((p) => priceKey(p) === inputs.priceModel) ?? null;
  const providers = [...new Set(PRICES.map((p) => p.provider))];
  return (
    <div className="price-picker">
      <div className="field">
        <label htmlFor={id}>Fill prices from the catalogue</label>
        <select
          id={id}
          value={chosen ? priceKey(chosen) : ''}
          onChange={(e) => onPick(PRICES.find((p) => priceKey(p) === e.target.value) ?? null)}
        >
          <option value="">My own prices (type them below)</option>
          {providers.map((prov) => (
            <optgroup key={prov} label={prov}>
              {PRICES.filter((p) => p.provider === prov).map((p) => (
                <option key={priceKey(p)} value={priceKey(p)}>
                  {p.displayName} (${p.inputPerM} in / ${p.outputPerM} out)
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      {chosen && <PriceSource p={chosen} />}
    </div>
  );
}

function PriceSource({ p }: { p: PriceEntry }) {
  const age = ageInDays(p.asOf);
  return (
    <div className="price-source">
      <p className="hint">
        List price for <strong>{p.channel}</strong>, checked on {p.asOf} from <a href={p.source}>the provider's pricing page</a>.
        {p.notes && <> {p.notes}</>}
      </p>
      {isStale(p) && (
        <p className="warn" role="status">
          This price is {age} days old (over {STALE_AFTER_DAYS}). Check the source before you rely on it.
        </p>
      )}
    </div>
  );
}

/** Same task, same tokens, every model in the catalogue: token cost only. */
export function ModelComparison({ inputs }: { inputs: UseCaseInputs }) {
  const rows = compareModels(inputs);
  const c = inputs.currency;
  return (
    <div className="model-compare">
      <h3>Same task on other models</h3>
      <p className="hint">
        Token cost per task with your current token mix and {totalCalls(inputs)} calls. A cheaper model may need more calls, more tokens or more human
        redo, so test before switching. Models with different tokenizers count the same text differently.
      </p>
      <div className="table-scroll">
        <table className="data">
          <caption className="visually-hidden">Token cost per task by model</caption>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col">Per task</th>
              <th scope="col">Per month</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={priceKey(r.entry)} className={priceKey(r.entry) === inputs.priceModel ? 'chosen' : undefined}>
                <th scope="row">
                  {r.entry.displayName} <span className="range">{r.entry.provider}</span>
                </th>
                <td>{money(r.perTask, c)}</td>
                <td>{money(r.perMonth, c)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {PRICES_NOT_INCLUDED && <p className="note">{PRICES_NOT_INCLUDED}</p>}
    </div>
  );
}
