// Builds apps/web/public/samples/focus-1.5-sample.csv: a SYNTHETIC FOCUS 1.5
// Cost and Usage file for trying the FOCUS Explorer. Provider and model names
// are the fictional ones the FOCUS specification itself uses ("Aura Web",
// "Solora AI"). Prices are invented and are not any real provider's prices.
// It also builds focus-1.5-invoice-detail-sample.csv (October issued, with a
// support fee the usage data does not show; November still Open; the
// November promotional credit not invoiced yet), focus-1.5-billing-period-sample.csv
// (October Closed, November Open) and focus-1.5-contract-commitment-sample.csv (the matching FOCUS
// Contract Commitment dataset) and fills ContractApplied in the usage rows so
// the Explorer can show how far each commitment has been fulfilled, and
// focus-1.5-sku-price-sample.csv (the matching SKU Price list), which has one
// price cut that the November usage was not charged at, so the price check
// has something to find.
// Run: node scripts/make-focus-sample.mjs
import { writeFileSync } from 'node:fs';

const COLS = ['BilledCost','BillingAccountId','BillingAccountName','BillingCurrency','BillingPeriodEnd','BillingPeriodStart',
  'ChargeCategory','ChargeClass','ChargeDescription','ChargeFrequency','ChargePeriodEnd','ChargePeriodStart',
  'CommitmentDiscountCategory','CommitmentDiscountId','CommitmentDiscountName','CommitmentDiscountQuantity','CommitmentDiscountStatus',
  'CommitmentDiscountType','CommitmentDiscountUnit',
  'ConsumedQuantity','ConsumedUnit','ContractedCost','ContractedUnitPrice','EffectiveCost','HostProviderName',
  'InvoiceDetailId','InvoiceId','InvoiceIssuerName','ListCost','ListUnitPrice','PricingCategory','PricingQuantity','PricingUnit','RegionId','RegionName',
  'ResourceId','ResourceName','ServiceCategory','ServiceName','ServiceProviderName','ServiceSubcategory','SkuId','SkuMeter',
  'SkuPriceDetails','SkuPriceId','SubAccountId','SubAccountName','Tags','ContractApplied','x_Environment'];

const months = [['2025-10-01T00:00:00Z','2025-11-01T00:00:00Z'],['2025-11-01T00:00:00Z','2025-12-01T00:00:00Z']];
const NEG = 0.9; // 10% negotiated discount on the contract
// Monthly commitment fee, spread over the usage it covers (FOCUS EffectiveCost).
// Used + unused effective cost always adds up to the fee.
const FEE = 400;
const UNUSED = [61.2, 18.4];
// Spend commitment: its quantity is the spend it covers, in USD.
const CD_NAME = '3-year compute spend plan';
const r2 = (x) => Math.round(x * 1e6) / 1e6;
const rows = [];

function row(o) {
  const base = { BillingAccountId: 'ba-7001', BillingAccountName: 'Example Ltd', BillingCurrency: 'USD', ChargeClass: '',
    HostProviderName: 'Aura Web', InvoiceIssuerName: 'Aura Web', ServiceProviderName: 'Aura Web', ChargeFrequency: 'Usage-Based' };
  rows.push({ ...base, ...o });
}

function usage(m, s) {
  const [start, end] = m;
  const list = r2(s.qty * s.listUnit / s.per), contracted = r2(list * NEG);
  const effective = s.effective ?? contracted;
  row({ BillingPeriodStart: start, BillingPeriodEnd: end, ChargePeriodStart: start, ChargePeriodEnd: end,
    ChargeCategory: 'Usage', ChargeDescription: s.desc, ConsumedQuantity: s.qty, ConsumedUnit: s.unit,
    ListUnitPrice: s.listUnit, ContractedUnitPrice: r2(s.listUnit * NEG), PricingQuantity: r2(s.qty / s.per), PricingUnit: s.pricingUnit,
    ListCost: list, ContractedCost: contracted, EffectiveCost: effective, BilledCost: s.billed ?? effective,
    PricingCategory: s.pricingCategory ?? 'Standard', RegionId: s.region ?? 'mu-east-1', RegionName: 'Example Region East',
    ResourceId: s.resource ?? '', ResourceName: s.resource ?? '', ServiceCategory: s.cat, ServiceSubcategory: s.sub, ServiceName: s.svc,
    SkuId: s.sku, SkuMeter: s.meter, SkuPriceId: s.sku + '-std', SkuPriceDetails: s.details ? JSON.stringify(s.details) : '',
    CommitmentDiscountCategory: s.cd ? 'Spend' : '', CommitmentDiscountId: s.cd ? 'cd-3yr-compute' : '',
    CommitmentDiscountStatus: s.cdStatus ?? '', CommitmentDiscountType: s.cd ? 'Flexible Spend Plan' : '',
    CommitmentDiscountName: s.cd ? CD_NAME : '', CommitmentDiscountQuantity: s.cd ? effective : '', CommitmentDiscountUnit: s.cd ? 'USD' : '',
    SubAccountId: s.team === 'data' ? 'proj-data' : 'proj-app', SubAccountName: s.team === 'data' ? 'Data platform' : 'Customer app',
    Tags: JSON.stringify({ team: s.team ?? 'app' }), x_Environment: s.env ?? 'prod' });
}

const model = (id, dir, cache) => ({ ModelDeveloper: 'Solora AI', ModelFamily: 'Solora Reasoning', ModelId: id, ModelVersion: '3.0', TokenDirection: dir, TokenCacheAction: cache });

months.forEach((m, i) => {
  const g = 1 + i * 0.15; // usage grows 15% month on month
  // Compute: part covered by a spend commitment (billed 0, effective = amortised), part on demand
  usage(m, { desc: 'General purpose VM hours', qty: 6000 * g, unit: 'Hours', per: 1, listUnit: 0.095, pricingUnit: 'Hours',
    cat: 'Compute', sub: 'Virtual Machines', svc: 'Aura Compute', sku: 'vm-gp-4', meter: 'VM Hours', resource: 'vm-pool-web',
    pricingCategory: 'Committed', cd: true, cdStatus: 'Used', billed: 0, effective: r2(FEE - UNUSED[i]) });
  usage(m, { desc: 'General purpose VM hours (on demand)', qty: 2500 * g, unit: 'Hours', per: 1, listUnit: 0.095, pricingUnit: 'Hours',
    cat: 'Compute', sub: 'Virtual Machines', svc: 'Aura Compute', sku: 'vm-gp-4', meter: 'VM Hours', resource: 'vm-pool-batch', team: 'data' });
  usage(m, { desc: 'Kubernetes cluster management', qty: 744, unit: 'Hours', per: 1, listUnit: 0.1, pricingUnit: 'Hours',
    cat: 'Compute', sub: 'Containers', svc: 'Aura Kubernetes', sku: 'k8s-mgmt', meter: 'Cluster Hours', resource: 'gke-prod' });
  // Unused part of the commitment
  row({ BillingPeriodStart: m[0], BillingPeriodEnd: m[1], ChargePeriodStart: m[0], ChargePeriodEnd: m[1], ChargeCategory: 'Usage',
    ChargeDescription: 'Unused spend commitment', ConsumedQuantity: '', ConsumedUnit: '', ListUnitPrice: 0, ContractedUnitPrice: 0,
    PricingQuantity: UNUSED[i], PricingUnit: 'USD', ListCost: 0, ContractedCost: 0, EffectiveCost: UNUSED[i], BilledCost: 0,
    PricingCategory: 'Committed', CommitmentDiscountName: CD_NAME, CommitmentDiscountQuantity: UNUSED[i], CommitmentDiscountUnit: 'USD', ServiceCategory: 'Compute', ServiceSubcategory: 'Virtual Machines', ServiceName: 'Aura Compute',
    CommitmentDiscountCategory: 'Spend', CommitmentDiscountId: 'cd-3yr-compute', CommitmentDiscountStatus: 'Unused',
    CommitmentDiscountType: 'Flexible Spend Plan', SkuId: 'cd-3yr-compute', SkuMeter: 'Commitment', SkuPriceId: 'cd-3yr-compute-unused', SkuPriceDetails: '',
    RegionId: '', RegionName: '', ResourceId: '', ResourceName: '', SubAccountId: 'proj-app', SubAccountName: 'Customer app', Tags: '{}', x_Environment: 'prod' });
  // The commitment fee itself: billed monthly, already spread into EffectiveCost above
  row({ BillingPeriodStart: m[0], BillingPeriodEnd: m[1], ChargePeriodStart: m[0], ChargePeriodEnd: m[1], ChargeCategory: 'Purchase',
    ChargeFrequency: 'Recurring', ChargeDescription: 'Monthly fee, 3-year spend commitment', ConsumedQuantity: '', ConsumedUnit: '',
    ListUnitPrice: FEE, ContractedUnitPrice: FEE, PricingQuantity: 1, PricingUnit: 'Months', ListCost: FEE, ContractedCost: FEE, EffectiveCost: 0, BilledCost: FEE,
    PricingCategory: 'Committed', CommitmentDiscountName: CD_NAME, CommitmentDiscountQuantity: FEE, CommitmentDiscountUnit: 'USD', ServiceCategory: 'Compute', ServiceSubcategory: 'Virtual Machines', ServiceName: 'Aura Compute',
    CommitmentDiscountCategory: 'Spend', CommitmentDiscountId: 'cd-3yr-compute', CommitmentDiscountStatus: '', CommitmentDiscountType: 'Flexible Spend Plan',
    SkuId: 'cd-3yr-compute', SkuMeter: 'Commitment', SkuPriceId: 'cd-3yr-compute-fee', SkuPriceDetails: '', RegionId: '', RegionName: '', ResourceId: '', ResourceName: '',
    SubAccountId: 'proj-app', SubAccountName: 'Customer app', Tags: '{}', x_Environment: 'prod' });
  usage(m, { desc: 'Object storage', qty: 18000 * g, unit: 'GB-Months', per: 1, listUnit: 0.02, pricingUnit: 'GB-Months',
    cat: 'Storage', sub: 'Object Storage', svc: 'Aura Object Store', sku: 'obj-std', meter: 'Storage', resource: 'bucket-assets' });
  usage(m, { desc: 'Data warehouse queries', qty: 42 * g, unit: 'TB', per: 1, listUnit: 6.25, pricingUnit: 'TB',
    cat: 'Analytics', sub: 'Data Processing', svc: 'Aura Warehouse', sku: 'dw-query', meter: 'Bytes Scanned', resource: 'dw-main', team: 'data' });
  usage(m, { desc: 'Internet egress', qty: 3200 * g, unit: 'GB', per: 1, listUnit: 0.085, pricingUnit: 'GB',
    cat: 'Networking', sub: 'Network Connectivity', svc: 'Aura Network', sku: 'egress', meter: 'Data Transfer Out' });
  // Generative AI tokens for a support assistant (synthetic prices per 1M tokens)
  const T = (desc, qty, listPerM, details) => usage(m, { desc, qty: Math.round(qty * g), unit: 'Tokens', per: 1e6, listUnit: listPerM,
    pricingUnit: '1000000 Tokens', cat: 'AI and Machine Learning', sub: 'Generative AI', svc: 'Solora Generative AI API',
    sku: `${details.ModelId.replace('solora-reasoning-', 'solora-')}-${details.TokenDirection.toLowerCase()}-${details.TokenCacheAction.toLowerCase()}`, meter: `${details.TokenCacheAction} ${details.TokenDirection} Tokens`,
    resource: 'support-assistant', details });
  T('Input tokens (uncached)', 140e6 * (i === 0 ? 1 : 0.7), 3, model('solora-reasoning-pro', 'Input', 'Uncached'));
  T('Cache read input tokens', 260e6 * (i === 0 ? 1 : 1.25), 0.3, model('solora-reasoning-pro', 'Input', 'Read'));
  T('Cache write input tokens', 12e6, 3.75, model('solora-reasoning-pro', 'Input', 'Write'));
  T('Output tokens', 48e6, 15, model('solora-reasoning-pro', 'Output', 'Uncached'));
  T('Input tokens, small model', 90e6, 0.25, { ...model('solora-lite', 'Input', 'Uncached'), ModelFamily: 'Solora Lite' });
  T('Output tokens, small model', 20e6, 1.25, { ...model('solora-lite', 'Output', 'Uncached'), ModelFamily: 'Solora Lite' });
  // Tax and a promotional credit
  row({ BillingPeriodStart: m[0], BillingPeriodEnd: m[1], ChargePeriodStart: m[0], ChargePeriodEnd: m[1], ChargeCategory: 'Tax', ChargeFrequency: 'Recurring',
    ChargeDescription: 'VAT', ListCost: 0, ContractedCost: 0, EffectiveCost: i === 0 ? 210.5 : 236.9, BilledCost: i === 0 ? 210.5 : 236.9, PricingQuantity: '', PricingUnit: '',
    ServiceCategory: 'Other', ServiceSubcategory: 'Other (Other)', ServiceName: 'Tax', Tags: '{}', x_Environment: '' });
  if (i === 1) row({ BillingPeriodStart: m[0], BillingPeriodEnd: m[1], ChargePeriodStart: m[0], ChargePeriodEnd: m[1], ChargeCategory: 'Credit', ChargeFrequency: 'One-Time',
    ChargeDescription: 'Promotional credit', ListCost: -150, ContractedCost: -150, EffectiveCost: -150, BilledCost: -150, PricingQuantity: '', PricingUnit: '',
    ServiceCategory: 'AI and Machine Learning', ServiceSubcategory: 'Generative AI', ServiceName: 'Solora Generative AI API', Tags: '{}', x_Environment: '' });
});

// One invoice per month from the invoice issuer.
const invoiceIdOf = (periodStart) => `INV-AW-${periodStart.slice(0, 7)}`;
// The November promotional credit has not reached an invoice yet, so it has no InvoiceId.
for (const r of rows) if (r.ChargeCategory !== 'Credit') r.InvoiceId = invoiceIdOf(r.BillingPeriodStart);
// Invoice lines: one per invoice, service and charge category; usage rows point to their line.
const lines = new Map();
for (const r of rows) {
  if (!r.InvoiceId) continue;
  const k = [r.InvoiceId, r.ServiceName, r.ChargeCategory].join('|');
  const l = lines.get(k) ?? { r, billed: 0, id: `LINE-${String(lines.size + 1).padStart(3, '0')}` };
  l.billed = r2(l.billed + Number(r.BilledCost || 0));
  lines.set(k, l);
  r.InvoiceDetailId = l.id;
}
// October's invoice also carries a support fee that is not in the usage data, so reconciliation finds a difference.
const oct0 = rows.find((r) => r.InvoiceId === invoiceIdOf(months[0][0]));
lines.set('support', { r: { ...oct0, ServiceName: 'Aura Support', ChargeCategory: 'Purchase' }, billed: 100, id: `LINE-${String(lines.size + 1).padStart(3, '0')}` });

// ContractApplied: Aura Web usage counts towards a 1-year spend agreement (cost);
// Solora tokens draw down a prepaid token pack (quantity, in millions of tokens).
const CONTRACT = 'AGR-EXAMPLE-2025';
for (const r of rows) {
  if (r.ChargeCategory !== 'Usage') continue;
  if (r.ServiceCategory === 'AI and Machine Learning')
    r.ContractApplied = JSON.stringify({ Elements: [{ ContractId: CONTRACT, ContractCommitmentId: 'CMT-TOKENS-Q4', ContractCommitmentAppliedQuantity: r.PricingQuantity, ContractCommitmentAppliedUnit: '1000000 Tokens' }] });
  else if (Number(r.BilledCost) > 0)
    r.ContractApplied = JSON.stringify({ Elements: [{ ContractId: CONTRACT, ContractCommitmentId: 'CMT-SPEND-FY26', ContractCommitmentAppliedCost: r.BilledCost }] });
}

const esc = (v) => { const s = v === undefined || v === null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = [COLS.join(','), ...rows.map((r) => COLS.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
writeFileSync(new URL('../apps/web/public/samples/focus-1.5-sample.csv', import.meta.url), csv);
console.log(`${rows.length} rows written`);

// Matching Contract Commitment dataset (FOCUS 1.5), same fictional provider names.
const CC_COLS = ['BillingCurrency','ContractCommitmentApplicability','ContractCommitmentBenefitCategory','ContractCommitmentCategory',
  'ContractCommitmentCost','ContractCommitmentCreated','ContractCommitmentDescription','ContractCommitmentDiscountPercentage',
  'ContractCommitmentDurationType','ContractCommitmentFulfillmentInterval','ContractCommitmentId','ContractCommitmentLastUpdated',
  'ContractCommitmentLifecycleStatus','ContractCommitmentModel','ContractCommitmentOfferCategory','ContractCommitmentPaymentInterval',
  'ContractCommitmentPaymentModel','ContractCommitmentPaymentUpfrontPercentage','ContractCommitmentPeriodEnd','ContractCommitmentPeriodStart',
  'ContractCommitmentQuantity','ContractCommitmentType','ContractCommitmentUnit','ContractId','ContractPeriodEnd','ContractPeriodStart',
  'InvoiceIssuerName','PricingCurrency','PricingCurrencyContractCommitmentCost','ServiceProviderName'];
const cc = (o) => ({ BillingCurrency: 'USD', ContractId: CONTRACT, ContractPeriodStart: '2025-10-01T00:00:00Z', ContractPeriodEnd: '2026-10-01T00:00:00Z',
  InvoiceIssuerName: 'Aura Web', PricingCurrency: 'USD', ContractCommitmentCreated: '2025-09-15T09:00:00Z', ContractCommitmentLastUpdated: '2025-09-15T09:00:00Z', ...o });
const ccRows = [
  cc({ ContractCommitmentId: 'CMT-SPEND-FY26', ContractCommitmentDescription: '1-year spend agreement, all Aura Web services', ContractCommitmentType: 'Enterprise Spend Agreement',
    ContractCommitmentCategory: 'Spend', ContractCommitmentModel: 'Discontinuous', ContractCommitmentBenefitCategory: 'Discount', ContractCommitmentOfferCategory: 'Negotiated',
    ContractCommitmentFulfillmentInterval: 'Full Period', ContractCommitmentDurationType: '1 Year', ContractCommitmentPaymentModel: 'No Upfront', ContractCommitmentPaymentInterval: 'Monthly',
    ContractCommitmentPaymentUpfrontPercentage: 0, ContractCommitmentCost: 13000, PricingCurrencyContractCommitmentCost: 13000, ContractCommitmentQuantity: '', ContractCommitmentUnit: '',
    ContractCommitmentDiscountPercentage: 0.1, ContractCommitmentPeriodStart: '2025-10-01T00:00:00Z', ContractCommitmentPeriodEnd: '2026-10-01T00:00:00Z',
    ContractCommitmentLifecycleStatus: 'Active', ContractCommitmentApplicability: JSON.stringify({ IsGlobalScope: true }), ServiceProviderName: 'Aura Web' }),
  cc({ ContractCommitmentId: 'CMT-TOKENS-Q4', ContractCommitmentDescription: 'Prepaid Solora token pack, Q4', ContractCommitmentType: 'API Credit Pack',
    ContractCommitmentCategory: 'Usage', ContractCommitmentModel: 'Discontinuous', ContractCommitmentBenefitCategory: 'Entitlement', ContractCommitmentOfferCategory: 'Public',
    ContractCommitmentFulfillmentInterval: 'Transactional', ContractCommitmentDurationType: '3 Months', ContractCommitmentPaymentModel: 'All Upfront', ContractCommitmentPaymentInterval: 'One-Time',
    ContractCommitmentPaymentUpfrontPercentage: 1, ContractCommitmentCost: 5000, PricingCurrencyContractCommitmentCost: 5000, ContractCommitmentQuantity: 2500, ContractCommitmentUnit: '1000000 Tokens',
    ContractCommitmentDiscountPercentage: 0.2, ContractCommitmentPeriodStart: '2025-10-01T00:00:00Z', ContractCommitmentPeriodEnd: '2026-01-01T00:00:00Z',
    ContractCommitmentLifecycleStatus: 'Active', ContractCommitmentApplicability: JSON.stringify({ InclusionOperator: 'Or', Inclusions: [{ Dimension: 'ServiceCategory', Operator: 'In', Values: ['AI and Machine Learning'] }] }),
    ServiceProviderName: 'Solora AI' }),
  cc({ ContractCommitmentId: 'CMT-SUPPORT-26', ContractCommitmentDescription: 'Business support plan from January', ContractCommitmentType: 'Support Plan',
    ContractCommitmentCategory: 'Spend', ContractCommitmentModel: 'Discontinuous', ContractCommitmentBenefitCategory: 'Other', ContractCommitmentOfferCategory: 'Public',
    ContractCommitmentFulfillmentInterval: 'Annual', ContractCommitmentDurationType: '1 Year', ContractCommitmentPaymentModel: 'No Upfront', ContractCommitmentPaymentInterval: 'Monthly',
    ContractCommitmentPaymentUpfrontPercentage: 0, ContractCommitmentCost: 6000, PricingCurrencyContractCommitmentCost: 6000, ContractCommitmentQuantity: '', ContractCommitmentUnit: '',
    ContractCommitmentDiscountPercentage: '', ContractCommitmentPeriodStart: '2026-01-01T00:00:00Z', ContractCommitmentPeriodEnd: '2027-01-01T00:00:00Z',
    ContractCommitmentLifecycleStatus: 'Pending', ContractCommitmentApplicability: JSON.stringify({ IsGlobalScope: true }), ServiceProviderName: 'Aura Web' }),
];
const ccCsv = [CC_COLS.join(','), ...ccRows.map((r) => CC_COLS.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
writeFileSync(new URL('../apps/web/public/samples/focus-1.5-contract-commitment-sample.csv', import.meta.url), ccCsv);
console.log(`${ccRows.length} contract commitments written`);

// Matching SKU Price dataset (FOCUS 1.5 preview): a List price for every SKU
// used, a Contracted price (10% off) under the same agreement, and:
//  - egress: price cut from 2025-11-01 (0.085 -> 0.08) that the November usage still charged the old price for;
//  - pro output tokens: price cut announced for 2026-02-01 (15 -> 12);
//  - vm-gp-4: also priced in EUR;
//  - k8s-mgmt: left out, so it shows as "not in the price list".
const SP_COLS = ['ChargeCategory','CommitmentDiscountCategory','ContractId','PricingCurrency','PricingCurrencyCategory','PricingRegionId',
  'PricingServiceName','PricingUnit','PurchaseDurationType','PurchasePaymentModel','QuantityTierMaximum','QuantityTierMinimum',
  'ServiceProviderName','SkuId','SkuPriceCreated','SkuPriceDescription','SkuPriceEffectiveEnd','SkuPriceEffectiveStart',
  'SkuPriceEligibility','SkuPriceId','SkuPriceLastUpdated','UnitPrice','UnitPriceType'];
const PUBLIC = JSON.stringify({ IsGlobalScope: true });
const OURS = JSON.stringify({ IsGlobalScope: false, InclusionOperator: 'Or', Inclusions: [{ Dimension: 'BillingAccountId', Operator: 'In', Values: ['ba-7001'] }] });
const seen = new Map();
for (const r of rows) if (r.ChargeCategory === 'Usage' && r.SkuPriceId && !seen.has(r.SkuPriceId)) seen.set(r.SkuPriceId, r);
const spRows = [];
const sp = (r, o) => spRows.push({ ChargeCategory: 'Usage', ContractId: '', PricingCurrency: 'USD', PricingCurrencyCategory: 'Payable', PricingRegionId: r.RegionId,
  PricingServiceName: r.ServiceName, PricingUnit: r.PricingUnit, QuantityTierMinimum: 0, QuantityTierMaximum: '', ServiceProviderName: r.ServiceProviderName,
  SkuId: r.SkuId, SkuPriceCreated: '2024-12-01T00:00:00Z', SkuPriceLastUpdated: '2025-09-15T00:00:00Z', SkuPriceEffectiveStart: '2025-01-01T00:00:00Z',
  SkuPriceEffectiveEnd: '', SkuPriceEligibility: PUBLIC, SkuPriceId: r.SkuPriceId, UnitPriceType: 'List',
  SkuPriceDescription: `${r.ChargeDescription.replace(/ \(on demand\)/, '')}, per ${{ '1000000 Tokens': 'million tokens', Hours: 'hour' }[r.PricingUnit] ?? r.PricingUnit}`, ...o });
const contracted = (r, o) => sp(r, { ContractId: CONTRACT, UnitPriceType: 'Contracted', SkuPriceEligibility: OURS, SkuPriceEffectiveStart: '2025-10-01T00:00:00Z', ...o });
const CHANGES = {
  'egress-std': { date: '2025-11-01T00:00:00Z', list: 0.08 },
  'solora-pro-output-uncached-std': { date: '2026-02-01T00:00:00Z', list: 12 },
};
for (const [id, r] of seen) {
  if (id === 'k8s-mgmt-std') continue;
  const list = Number(r.ListUnitPrice);
  const ch = CHANGES[id];
  if (ch) {
    sp(r, { UnitPrice: list, SkuPriceEffectiveEnd: ch.date });
    sp(r, { UnitPrice: ch.list, SkuPriceEffectiveStart: ch.date, SkuPriceLastUpdated: '2025-10-15T00:00:00Z' });
    contracted(r, { UnitPrice: r2(list * NEG), SkuPriceEffectiveEnd: ch.date });
    contracted(r, { UnitPrice: r2(ch.list * NEG), SkuPriceEffectiveStart: ch.date, SkuPriceLastUpdated: '2025-10-15T00:00:00Z' });
  } else {
    sp(r, { UnitPrice: list });
    contracted(r, { UnitPrice: r2(list * NEG) });
  }
  if (id === 'vm-gp-4-std') sp(r, { UnitPrice: 0.088, PricingCurrency: 'EUR' });
}
const spCsv = [SP_COLS.join(','), ...spRows.map((r) => SP_COLS.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
writeFileSync(new URL('../apps/web/public/samples/focus-1.5-sku-price-sample.csv', import.meta.url), spCsv);
console.log(`${spRows.length} SKU prices written`);

// Matching Invoice Detail dataset (FOCUS 1.5): one line per service and charge category per month.
const ID_COLS = ['BilledCost','BillingAccountId','BillingCurrency','BillingPeriodEnd','BillingPeriodStart','ChargeCategory','InvoiceDetailCreated',
  'InvoiceDetailDescription','InvoiceDetailGrain','InvoiceDetailId','InvoiceDetailLastUpdated','InvoiceId','InvoiceIssueDate','InvoiceIssueStatus',
  'InvoiceIssuerName','PaymentDueDate','PaymentTerms','ReferenceInvoiceId'];
const idRows = [];
for (const { r, billed, id } of lines.values()) {
  const oct = r.BillingPeriodStart.startsWith('2025-10');
  const created = oct ? '2025-11-02T10:00:00Z' : '2025-12-01T06:00:00Z';
  idRows.push({ BilledCost: billed, BillingAccountId: r.BillingAccountId, BillingCurrency: r.BillingCurrency, BillingPeriodEnd: r.BillingPeriodEnd,
    BillingPeriodStart: r.BillingPeriodStart, ChargeCategory: r.ChargeCategory, InvoiceDetailCreated: created, InvoiceDetailLastUpdated: created,
    InvoiceDetailDescription: `${r.ServiceName} ${r.ChargeCategory.toLowerCase()}`, InvoiceDetailGrain: JSON.stringify(r.ChargeCategory === 'Tax' ? {} : { ServiceName: r.ServiceName }),
    InvoiceDetailId: id, InvoiceId: r.InvoiceId, InvoiceIssueDate: oct ? '2025-11-03T00:00:00Z' : '',
    InvoiceIssueStatus: oct ? 'Issued' : 'Open', InvoiceIssuerName: r.InvoiceIssuerName, PaymentDueDate: oct ? '2025-12-03T00:00:00Z' : '',
    PaymentTerms: 'Net 30', ReferenceInvoiceId: r.InvoiceId });
}
const idCsv = [ID_COLS.join(','), ...idRows.map((r) => ID_COLS.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
writeFileSync(new URL('../apps/web/public/samples/focus-1.5-invoice-detail-sample.csv', import.meta.url), idCsv);
console.log(`${idRows.length} invoice lines written`);

// Matching Billing Period dataset (FOCUS 1.5).
const BP_COLS = ['BillingPeriodCreated','BillingPeriodEnd','BillingPeriodLastUpdated','BillingPeriodStart','BillingPeriodStatus','InvoiceIssuerName'];
const bpRows = [
  { BillingPeriodStart: months[0][0], BillingPeriodEnd: months[0][1], BillingPeriodStatus: 'Closed', BillingPeriodCreated: '2025-10-01T00:00:00Z', BillingPeriodLastUpdated: '2025-11-03T00:00:00Z' },
  { BillingPeriodStart: months[1][0], BillingPeriodEnd: months[1][1], BillingPeriodStatus: 'Open', BillingPeriodCreated: '2025-11-01T00:00:00Z', BillingPeriodLastUpdated: '2025-12-01T06:00:00Z' },
].map((p) => ({ ...p, InvoiceIssuerName: 'Aura Web' }));
const bpCsv = [BP_COLS.join(','), ...bpRows.map((r) => BP_COLS.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
writeFileSync(new URL('../apps/web/public/samples/focus-1.5-billing-period-sample.csv', import.meta.url), bpCsv);
console.log(`${bpRows.length} billing periods written`);
