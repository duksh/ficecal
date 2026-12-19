import { useState } from 'react';
import { checkCharges, isEffective, negotiatedRates, priceChanges, type FocusReport, type PriceChange, type SkuPriceReport } from '@ficecal/focus';
import { ChecksSection } from './FocusChecks';
import { money, pct } from '../lib/format';
import { unitLabel, unitPrice } from '../lib/units';

const day = (iso: string) => (iso ? iso.slice(0, 10) : '?');
const today = () => new Date().toISOString().slice(0, 10);
const per = (unit: string) => `per ${unitLabel(unit)}`;
/** The unit, unless the provider's description already says it ("…, per GB"). */
const perIfNeeded = (description: string, unit: string) => (/\bper\b/i.test(description) ? '' : per(unit));
const change = (c: PriceChange) => (c.to === null ? 'withdrawn' : c.from ? `${c.to > c.from ? '+' : ''}${pct(c.to / c.from - 1).replace('-', '−')}` : 'new');

/** FOCUS SKU Price dataset: the price list, negotiated rates, price changes, and a check of charged prices. */
export function PricesReport({ name, report, usage }: { name: string; report: SkuPriceReport; usage?: { name: string; report: FocusReport } }) {
  const usageEnd = usage?.report.lastChargePeriodEnd?.slice(0, 10);
  const [picked, setPicked] = useState<string | null>(null);
  const asOfDay = picked ?? usageEnd ?? today();
  const asOf = `${asOfDay}T00:00:00Z`;
  const t = Date.parse(asOf);

  const errors = report.issues.filter((i) => i.severity === 'error');
  const inEffect = report.prices.filter((p) => isEffective(p, t)).length;
  const rates = negotiatedRates(report.prices, asOf);
  const changes = priceChanges(report.prices, asOf);
  const upcoming = changes.filter((c) => c.upcoming);
  const check = usage ? checkCharges(report.prices, usage.report.priceObservations) : null;
  const over = check ? Object.entries(check.differenceByCurrency).filter(([, v]) => Math.abs(v) > 0.005) : [];

  return (
    <>
      <section className={`panel answer ${report.conforms ? 'verdict-saves' : 'verdict-costs-more'}`} aria-labelledby="sp-answer">
        <h2 id="sp-answer">Price list</h2>
        <p className="verdict">
          {report.conforms
            ? `Looks like a valid FOCUS ${report.focusVersion} SKU Price file`
            : `${report.header.missing.Mandatory.length + errors.length} problem${report.header.missing.Mandatory.length + errors.length === 1 ? '' : 's'} to fix in the SKU Price file`}
        </p>
        <p className="headline">
          {name}: <strong>{report.prices.length}</strong> price{report.prices.length === 1 ? '' : 's'} for <strong>{report.skuCount}</strong> SKU
          {report.skuCount === 1 ? '' : 's'} from {report.providers.join(', ') || 'an unnamed provider'}.{' '}
          {check &&
            (check.mismatches.length === 0
              ? <>Every price FiceCal could compare in {usage!.name} matches the price list.</>
              : <><strong>{check.mismatches.length}</strong> charged price{check.mismatches.length === 1 ? ' differs' : 's differ'} from the price list
                {over.length > 0 && <>, a difference of <strong>{over.map(([c, v]) => `${v > 0 ? '+' : ''}${money(v, c, 2)}`).join(', ')}</strong></>}.</>)}
        </p>
        <div className="field">
          <label htmlFor="sp-asof">Prices as of</label>
          <input id="sp-asof" type="date" value={asOfDay} onChange={(e) => setPicked(e.target.value || null)} />
          <p className="hint">{usageEnd && !picked ? 'The end of your usage data.' : 'Change the date to see the price list on another day.'}</p>
        </div>
        <dl className="kpis">
          <div><dt>Prices in effect</dt><dd>{inEffect}</dd></div>
          <div><dt>Negotiated rates</dt><dd>{rates.length}</dd></div>
          <div><dt>Upcoming changes</dt><dd>{upcoming.length}</dd></div>
          {check && check.comparedRows > 0 && <div><dt>Charged rows matching the price list</dt><dd>{pct(check.matchedRows / check.comparedRows)}</dd></div>}
        </dl>
      </section>

      {check && (
        <section className="panel" aria-labelledby="sp-check">
          <h2 id="sp-check">Were you charged the listed price?</h2>
          <p>
            FiceCal compared the unit prices in {usage!.name} with the price in effect on each charge's start date: <strong>{check.matchedRows}</strong> of{' '}
            <strong>{check.comparedRows}</strong> usage rows match.
          </p>
          {check.mismatches.length > 0 && (
            <div className="table-scroll">
              <table className="data">
                <caption>Prices that differ from the price list</caption>
                <thead>
                  <tr><th scope="col">Price</th><th scope="col">Type</th><th scope="col">Charged</th><th scope="col">Price list</th><th scope="col">Charges from</th><th scope="col">Difference</th></tr>
                </thead>
                <tbody>
                  {check.mismatches.map((m) => (
                    <tr key={m.skuPriceId + m.type + m.charged}>
                      <th scope="row">{m.description || m.skuPriceId} <span className="range">{m.skuPriceId}</span></th>
                      <td>{m.type}</td>
                      <td>{unitPrice(m.charged, m.currency)} <span className="range">{perIfNeeded(m.description, m.unit)}</span></td>
                      <td>{unitPrice(m.expected, m.currency)}</td>
                      <td className="nowrap">{day(m.from)}{m.to !== m.from && <> to {day(m.to)}</>}</td>
                      <td className={m.difference > 0 ? 'warn' : undefined}>{m.difference > 0 ? '+' : ''}{money(m.difference, m.currency, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {check.notInPriceList.length > 0 && (
            <p className="warn" role="status">
              Not in the price list: {check.notInPriceList.join(', ')}. Ask your provider for these prices, or check the export covers every service.
            </p>
          )}
          {check.notComparableRows > 0 && (
            <p className="hint">
              {check.notComparableRows} row{check.notComparableRows === 1 ? ' was' : 's were'} not compared: the price list has no single price for that currency, unit and date (for example several quantity tiers).
            </p>
          )}
          {usage!.report.priceObservationsTruncated && <p className="hint">The usage file has very many distinct prices; only the first 50,000 groups were checked.</p>}
          <details className="why">
            <summary>How does the price check work?</summary>
            <ul>
              <li>It is like checking a supermarket receipt against the shelf labels: for each charge, FiceCal finds the price list entry with the same SkuPriceId, currency and unit that was in effect on the charge's start date.</li>
              <li><strong>List</strong> prices are compared with ListUnitPrice, and your <strong>Contracted</strong> prices with ContractedUnitPrice.</li>
              <li>The difference is (charged − listed) × pricing quantity. It counts the contracted price where both were compared, so a mismatch is not counted twice.</li>
              <li>A common cause is a price change that the bill has not picked up yet, or a negotiated rate that was not applied.</li>
            </ul>
            <p className="note">SKU Price is a preview dataset in FOCUS 1.5. Records are unique on ServiceProviderName, SkuPriceId, ContractId, SkuPriceEffectiveStart, PricingCurrency and UnitPriceType.</p>
          </details>
        </section>
      )}

      {rates.length > 0 && (
        <section className="panel" aria-labelledby="sp-rates">
          <h2 id="sp-rates">Your negotiated rates on {asOfDay}</h2>
          <div className="table-scroll">
            <table className="data">
              <caption className="visually-hidden">Contracted prices compared with the public list price</caption>
              <thead><tr><th scope="col">Price</th><th scope="col">List price</th><th scope="col">Your price</th><th scope="col">Discount</th></tr></thead>
              <tbody>
                {rates.map((r) => (
                  <tr key={r.price.row}>
                    <th scope="row">{r.price.description || r.price.skuPriceId} <span className="range">{r.price.contractId}</span></th>
                    <td>{unitPrice(r.listUnitPrice, r.price.pricingCurrency)} <span className="range">{perIfNeeded(r.price.description, r.price.pricingUnit)}</span></td>
                    <td>{unitPrice(r.price.unitPrice, r.price.pricingCurrency)}</td>
                    <td>{pct(r.discount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel" aria-labelledby="sp-changes">
        <h2 id="sp-changes">Price changes</h2>
        {changes.length === 0 ? (
          <p>No price in this file changes or ends.</p>
        ) : (
          <div className="table-scroll">
            <table className="data">
              <caption className="visually-hidden">Price changes, oldest first</caption>
              <thead><tr><th scope="col">From</th><th scope="col">Price</th><th scope="col">Type</th><th scope="col">Old</th><th scope="col">New</th><th scope="col">Change</th></tr></thead>
              <tbody>
                {changes.map((c) => (
                  <tr key={`${c.price.row}-${c.kind}`}>
                    <td className="nowrap">{day(c.date)} {c.upcoming && <span className="chip tone-warn">Upcoming</span>}</td>
                    <th scope="row">{c.price.description || c.price.skuPriceId} {perIfNeeded(c.price.description, c.price.pricingUnit) && <span className="range">{perIfNeeded(c.price.description, c.price.pricingUnit)}</span>}</th>
                    <td>{c.price.unitPriceType}</td>
                    <td>{unitPrice(c.from, c.price.pricingCurrency)}</td>
                    <td>{c.to === null ? '—' : unitPrice(c.to, c.price.pricingCurrency)}</td>
                    <td>{change(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint">“Upcoming” means after {asOfDay}. Use upcoming cuts when you forecast, and upcoming rises when you decide whether to commit now.</p>
      </section>

      <ChecksSection id="sp-check-cols" title={`SKU Price checks (FOCUS ${report.focusVersion}, preview dataset)`} datasetName="SKU Price" header={report.header} issues={report.issues} />
    </>
  );
}
