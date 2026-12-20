/**
 * Provider readiness simulation: what happens when each cloud provider's
 * FOCUS export, as the provider documents it today, is loaded into FiceCal v2.
 *
 * For each provider profile (profiles.ts, every fact with a source):
 *   1. Build a Cost and Usage file with exactly the columns of the FOCUS
 *      version the provider exports (lists taken from the FOCUS_Spec repo tags,
 *      spec/cost-and-usage-columns-v*.txt).
 *   2. Fill it from FiceCal's own conformant FOCUS 1.5 sample, then blank the
 *      columns the provider documents as null, and drop SkuPriceDetails token
 *      keys when the provider does not populate them.
 *   3. Run FiceCal's real FOCUS pipeline: header check, row validation and the
 *      1.5 requirements-model rules (CostAndUsage), token metrics, and the
 *      features that depend on particular columns.
 *
 * This is a BEST CASE for each provider: values that FiceCal's sample gets
 * right stay right, so only missing columns and documented nulls count
 * against a provider. Real exports can have more problems, not fewer.
 *
 * Run:  npx vite-node simulations/providers/run-providers.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { analyseFocusCsv, parseCsv, summariseConformance, suggestedConditions } from '../../packages/focus/src/index';
import { PROVIDERS, type ProviderProfile } from './profiles';

const sample = parseCsv(readFileSync('apps/web/public/samples/focus-1.5-sample.csv', 'utf8'));
const sHeader = sample[0]!;
const sRows = sample.slice(1);
const cols = (v: string) => readFileSync(`simulations/providers/spec/cost-and-usage-columns-${v}.txt`, 'utf8').split('\n').filter(Boolean);

/** Columns that exist in older versions under a name FiceCal's 1.5 sample does not carry. */
const DERIVED: Record<string, string> = { ProviderName: 'ServiceProviderName', PublisherName: 'ServiceProviderName' };
/**
 * Columns FiceCal's sample does not carry but older or fuller exports do: give them a
 * conformant value so they are not counted as provider failures (best case).
 */
const FILL: Record<string, (get: (c: string) => string) => string> = {
  BillingAccountType: () => 'Billing Account',
  SubAccountType: (g) => (g('SubAccountId') ? 'Project' : ''),
  ResourceType: (g) => (g('ResourceId') ? 'Virtual Machine' : ''),
  PricingCurrency: (g) => g('BillingCurrency'),
  PricingCurrencyEffectiveCost: (g) => g('EffectiveCost'),
  PricingCurrencyListUnitPrice: (g) => g('ListUnitPrice'),
  PricingCurrencyContractedUnitPrice: (g) => g('ContractedUnitPrice'),
};
const TOKEN_KEYS = ['TokenDirection', 'TokenCacheAction', 'ModelId', 'ModelDeveloper', 'ModelFamily', 'ModelVersion'];

const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function buildExport(p: ProviderProfile): string {
  const header = cols(p.focusVersion);
  const lines = [header.join(',')];
  for (const r of sRows) {
    const get = (c: string) => {
      const i = sHeader.indexOf(DERIVED[c] ?? c);
      return i >= 0 ? r[i] ?? '' : '';
    };
    const out = header.map((c) => {
      if (p.nullColumns.includes(c)) return '';
      let v = sHeader.includes(c) || DERIVED[c] ? get(c) : FILL[c]?.(get) ?? '';
      if (c === 'SkuPriceDetails' && v && !p.tokenDetailInSkuPriceDetails) {
        try {
          const o = JSON.parse(v) as Record<string, unknown>;
          for (const k of TOKEN_KEYS) delete o[k];
          v = Object.keys(o).length ? JSON.stringify(o) : '';
        } catch { /* keep as is */ }
      }
      return v;
    });
    lines.push(out.map(esc).join(','));
  }
  return lines.join('\n') + '\n';
}

export interface ProviderResult {
  provider: string;
  focusVersion: string;
  status: string;
  loadable: boolean;
  columns: number;
  missingMandatory: string[];
  missingConditional: string[];
  missingRecommended: string[];
  rules: { total: number; checked: number; passed: number; mustFailures: number; shouldFailures: number; missingColumn: number };
  /** Share of checked rules that passed. */
  passRate: number | null;
  issues: string[];
  /** true = works, false = cannot work, null = depends on data the provider does not document. */
  features: Record<string, boolean | null>;
  tokenomics: Record<string, boolean | null>;
}

function run(p: ProviderProfile): ProviderResult {
  if (!p.focusVersion || p.focusVersion === 'none') {
    return {
      provider: p.name, focusVersion: 'none', status: p.status, loadable: false, columns: 0,
      missingMandatory: [], missingConditional: [], missingRecommended: [],
      rules: { total: 0, checked: 0, passed: 0, mustFailures: 0, shouldFailures: 0, missingColumn: 0 }, passRate: null,
      issues: ['No FOCUS export: FiceCal cannot read the native billing data without a conversion step.'],
      features: Object.fromEntries(Object.keys(FEATURE_TESTS).map((k) => [k, false])),
      tokenomics: p.tokenomics,
    };
  }
  const csv = buildExport(p);
  const rep = analyseFocusCsv(csv);
  const s = summariseConformance(rep.conformance, new Set(suggestedConditions(rep.conformance)));
  const header = new Set(cols(p.focusVersion));
  const has = (c: string, nonNull = true) => header.has(c) && !(nonNull && p.nullColumns.includes(c));
  return {
    provider: p.name, focusVersion: p.focusVersion, status: p.status, loadable: true, columns: header.size,
    missingMandatory: rep.header.missing.Mandatory, missingConditional: rep.header.missing.Conditional, missingRecommended: rep.header.missing.Recommended,
    rules: { total: s.total, checked: s.checked, passed: s.passed, mustFailures: s.errors, shouldFailures: s.warnings, missingColumn: s.missingColumn },
    passRate: s.checked ? s.passed / s.checked : null,
    issues: rep.issues.filter((i) => i.severity === "error").map((i) => `${i.column}: ${i.message}`).slice(0, 8),
    features: Object.fromEntries(Object.entries(FEATURE_TESTS).map(([k, f]) => [k, f(has, rep, p)])),
    tokenomics: p.tokenomics,
  };
}

type Has = (c: string, nonNull?: boolean) => boolean;
type Rep = ReturnType<typeof analyseFocusCsv>;
/** Which FiceCal v2 features work on this provider's export, and the columns each needs. */
const FEATURE_TESTS: Record<string, (has: Has, rep: Rep, p: ProviderProfile) => boolean | null> = {
  'Spend by service category': (has) => has('BilledCost') && has('EffectiveCost') && has('ServiceCategory'),
  'List → contracted → effective savings': (has) => has('ListCost') && has('ContractedCost') && has('EffectiveCost'),
  'Commitment used vs unused': (has) => has('CommitmentDiscountStatus') && has('CommitmentDiscountId'),
  'Unit price check (needs SkuPriceId, prices, quantities)': (has) => has('SkuPriceId') && has('ListUnitPrice') && has('ContractedUnitPrice') && has('PricingQuantity'),
  'Invoice reconciliation (InvoiceId)': (has) => has('InvoiceId'),
  'Line-level invoice match (InvoiceDetailId, 1.5)': (has) => has('InvoiceDetailId'),
  'Contract commitment fulfilment (ContractApplied, 1.3+)': (has) => has('ContractApplied'),
  'Pricing-currency view (credits, 1.2+)': (has) => has('PricingCurrency'),
  // The sample's AI rows only prove the columns can carry tokens; whether the provider puts
  // model token usage there is a documented fact (true), documented absent (false) or unknown (null).
  'AI token metrics (tokens, cost per 1M)': (has, rep, p) =>
    has('ConsumedQuantity') && has('ConsumedUnit') && (rep.tokens?.tokenRows ?? 0) > 0 ? p.tokenomics.tokenUsageInBill : false,
  'Cost by model and cache efficiency (1.5 token keys)': (_h, rep, p) => (p.tokenDetailInSkuPriceDetails && rep.tokens?.cacheHitRate != null ? true : false),
  'Who used it (PrincipalId / RequesterDetails, 1.5)': (has) => has('PrincipalId') || has('RequesterDetails'),
  'Carbon per region (RegionId)': (has) => has('RegionId'),
};

/** Reference: what any provider would unlock with a complete FOCUS 1.5 export, token keys included. */
const FULL_15: ProviderProfile = {
  name: 'Full FOCUS 1.5', focusVersion: 'v1.5', status: 'what-if reference', nullColumns: [], tokenDetailInSkuPriceDetails: true, otherDatasets: ['all four'],
  tokenomics: { tokenUsageInBill: true, directionSplit: true, cacheSplit: true, modelId: true, requesterIdentity: true }, notes: [], sources: [],
};
const results = [...PROVIDERS, FULL_15].map(run);
for (const r of results) {
  const f = Object.values(r.features).filter((x) => x === true).length;
  console.log(`${r.provider.padEnd(14)} FOCUS ${r.focusVersion.padEnd(5)} ${r.status.padEnd(28)} cols ${String(r.columns).padStart(2)}  missing M/C/R ${r.missingMandatory.length}/${r.missingConditional.length}/${r.missingRecommended.length}  rules checked ${r.rules.checked} passed ${r.passRate === null ? '  n/a' : (100 * r.passRate).toFixed(0).padStart(4) + '%'} MUST fails ${r.rules.mustFailures}  missing-col rules ${r.rules.missingColumn}  features ${f}/${Object.keys(FEATURE_TESTS).length}`);
  if (r.missingMandatory.length) console.log(`    missing mandatory: ${r.missingMandatory.join(', ')}`);
}
mkdirSync('simulations/results', { recursive: true });
writeFileSync('simulations/results/providers.json', JSON.stringify({ generated: '2026-12-20', providers: PROVIDERS, results }, null, 1));
console.log('wrote simulations/results/providers.json');
