/**
 * What each provider's billing export offers today, from the provider's own
 * documentation where possible. Checked 20 December 2026. Every profile lists
 * its sources; anything not documented is null ("unknown"), never assumed.
 */

export type FocusVersion = 'v1.0' | 'v1.2' | 'v1.3' | 'v1.4' | 'v1.5' | 'none';

export interface ProviderProfile {
  name: string;
  focusVersion: FocusVersion;
  /** GA, preview, beta, and how you get it. */
  status: string;
  /** Cost and Usage columns the provider documents as always null. */
  nullColumns: string[];
  /** Does SkuPriceDetails carry FOCUS 1.5 token keys (TokenDirection, TokenCacheAction, ModelId)? */
  tokenDetailInSkuPriceDetails: boolean;
  /** FOCUS datasets other than Cost and Usage that the provider publishes. */
  otherDatasets: string[];
  /**
   * Tokenomics practices visible in the provider's billing data (true / false / null = not documented).
   * tokenUsageInBill: AI model usage appears in the FOCUS export with token quantities.
   * directionSplit: input and output tokens are separate rows or SKUs.
   * cacheSplit: cache read and cache write tokens are separable.
   * modelId: the model is identifiable per row.
   * requesterIdentity: who or what made the request (PrincipalId / RequesterDetails, FOCUS 1.5).
   */
  tokenomics: { tokenUsageInBill: boolean | null; directionSplit: boolean | null; cacheSplit: boolean | null; modelId: boolean | null; requesterIdentity: boolean | null };
  notes: string[];
  sources: { title: string; url: string; date: string }[];
}

export const PROVIDERS: ProviderProfile[] = [
  {
    name: 'AWS',
    focusVersion: 'v1.2',
    status: 'GA (Data Exports, S3)',
    nullColumns: [],
    tokenDetailInSkuPriceDetails: false,
    otherDatasets: [],
    tokenomics: { tokenUsageInBill: null, directionSplit: null, cacheSplit: null, modelId: null, requesterIdentity: false },
    notes: ['Export "FOCUS 1.2 with AWS columns" (x_Discounts, x_Operation, x_ServiceCode); FOCUS 1.0 export also offered.', 'AWS\'s conformance-gap list could not be located from the docs, so no null columns are simulated: AWS is a best case.'],
    sources: [
      { title: 'FOCUS for AI readiness tracker (data checked 2026-10-20)', url: 'https://thetokenledger.com/focus-for-ai', date: '2026-10-20' },
      { title: 'FOCUS 1.2 with AWS columns (table dictionary)', url: 'https://docs.aws.amazon.com/cur/latest/userguide/table-dictionary-focus-1-2-aws.html', date: 'n/a' },
      { title: 'Get started with FOCUS from AWS', url: 'https://focus.finops.org/get-started/aws/', date: 'n/a' },
    ],
  },
  {
    name: 'Microsoft Azure',
    focusVersion: 'v1.2',
    status: 'Preview dataset (Cost Management exports); 1.4 announced',
    // Null in every row per the dataset schema. Partly null (not simulated): ContractedCost, ListCost, SkuId,
    // SkuPriceId, PublisherName, ChargeDescription, ServiceName; InvoiceId unsupported for EA accounts.
    nullColumns: ['AvailabilityZone', 'CapacityReservationId', 'CapacityReservationStatus', 'CommitmentDiscountQuantity', 'CommitmentDiscountStatus', 'CommitmentDiscountUnit', 'SkuPriceDetails'],
    tokenDetailInSkuPriceDetails: false,
    otherDatasets: [],
    tokenomics: { tokenUsageInBill: null, directionSplit: null, cacheSplit: null, modelId: false, requesterIdentity: false },
    notes: ['Microsoft\'s own conformance summary scores the 1.2-preview dataset at 94 % (last updated 2026-02-11).', 'FOCUS 1.4 support announced at FinOps X 2026 (per tracker).', 'SkuPriceDetails null; x_SkuDetails JSON to be "removed when SkuPriceDetails is ready".'],
    sources: [
      { title: 'FOCUS conformance summary (last updated 2026-02-11)', url: 'https://learn.microsoft.com/en-us/cloud-computing/finops/focus/conformance-summary', date: '2026-02-11' },
      { title: 'Cost and usage details (FOCUS) dataset schema, version 1.2-preview', url: 'https://learn.microsoft.com/en-us/azure/cost-management-billing/dataset-schema/cost-usage-details-focus', date: '2025-10-09' },
      { title: 'FOCUS 1.2 in Microsoft Cost Management (posted 2025-06-17, modified 2025-07-06)', url: 'https://techcommunity.microsoft.com/blog/finopsblog/focus-1-2-in-microsoft-cost-management-unified-multi-cloud-multi-currency-report/4423852', date: '2025-07-06' },
      { title: 'FOCUS for AI readiness tracker', url: 'https://thetokenledger.com/focus-for-ai', date: '2026-10-20' },
    ],
  },
  {
    name: 'Google Cloud',
    focusVersion: 'v1.2',
    status: 'Preview (BigQuery FOCUS export, Pre-GA terms)',
    // From Google's conformance tables as summarised by the fetch tool (not verbatim; verify before citing).
    nullColumns: ['BillingAccountName', 'ChargeFrequency', 'InvoiceIssuerName', 'ResourceType', 'ServiceCategory', 'Tags', 'CapacityReservationId', 'CapacityReservationStatus', 'CommitmentDiscountQuantity', 'CommitmentDiscountUnit', 'ServiceSubcategory', 'SkuMeter', 'SkuPriceDetails', 'SubAccountType', 'InvoiceId'],
    tokenDetailInSkuPriceDetails: false,
    otherDatasets: [],
    tokenomics: { tokenUsageInBill: null, directionSplit: null, cacheSplit: null, modelId: null, requesterIdentity: false },
    notes: ['ChargeCategory "Purchase" and "Credit" not supported (per Google\'s tables).', 'Null-column list comes from a tool summary of Google\'s conformance tables, not verbatim text: lower confidence.'],
    sources: [
      { title: 'FOCUS for AI readiness tracker', url: 'https://thetokenledger.com/focus-for-ai', date: '2026-10-20' },
      { title: 'FOCUS export to BigQuery (Preview)', url: 'https://docs.cloud.google.com/billing/docs/how-to/export-data-bigquery-tables/focus-export', date: '2026-12-10' },
      { title: 'Get started with FOCUS from Google Cloud', url: 'https://focus.finops.org/get-started/google-cloud/', date: 'n/a' },
    ],
  },
  {
    name: 'Alibaba Cloud',
    focusVersion: 'v1.0',
    status: 'Invitation-only preview (OSS bucket, CSV)',
    nullColumns: ['CommitmentDiscountStatus', 'ChargeDescription', 'ConsumedQuantity', 'ConsumedUnit', 'ContractedCost', 'ContractedUnitPrice', 'SkuId', 'SkuPriceId', 'PricingQuantity'],
    tokenDetailInSkuPriceDetails: false,
    otherDatasets: [],
    tokenomics: { tokenUsageInBill: false, directionSplit: false, cacheSplit: false, modelId: false, requesterIdentity: false },
    notes: ['"Cannot be used for reconciliation" (provider).', 'CommitmentDiscountStatus does not say Used or Unused on covered usage.', 'ConsumedQuantity is always null, so no token counts at all.'],
    sources: [
      { title: 'Export Alibaba Cloud FOCUS 1.0 (preview) (last updated 2026-10-10)', url: 'https://www.alibabacloud.com/help/en/user-center/exporting-alibaba-cloud-focus1-0-preview', date: '2026-10-10' },
      { title: 'Field differences of Alibaba Cloud FOCUS 1.0 (preview) (last updated 2026-04-09)', url: 'https://www.alibabacloud.com/help/en/user-center/field-differences-of-alibaba-cloud-focus-1-0-preview', date: '2026-04-09' },
    ],
  },
  {
    name: 'OVHcloud',
    focusVersion: 'v1.3',
    status: 'Cost Center bucket export (API; beta Dec 2026)',
    nullColumns: [],
    tokenDetailInSkuPriceDetails: false,
    otherDatasets: [],
    tokenomics: { tokenUsageInBill: null, directionSplit: null, cacheSplit: null, modelId: null, requesterIdentity: false },
    notes: ['FOCUS 1.3 CSV to an S3-compatible bucket, daily or hourly, month to date.', 'focus.finops.org still lists v1.0 (out of date).', 'No conformance gap list published.'],
    sources: [
      { title: 'Exporting billing data to a bucket (last updated 2026-11-17)', url: 'https://docs.ovhcloud.com/en/guides/manage-and-operate/cost-center/export-billing-data-to-bucket', date: '2026-11-17' },
      { title: 'OVHcloud Labs: FOCUS-compliant data for Public Cloud', url: 'https://labs.ovhcloud.com/en/finops-focus/', date: '2025-09-09' },
    ],
  },
  {
    name: 'Scaleway',
    focusVersion: 'none',
    status: 'No FOCUS export (FinOps API v2beta1, raw charges)',
    nullColumns: [],
    tokenDetailInSkuPriceDetails: false,
    otherDatasets: [],
    tokenomics: { tokenUsageInBill: null, directionSplit: null, cacheSplit: null, modelId: null, requesterIdentity: false },
    notes: ['FinOps API returns raw consumption; "might show slight differences" from billing data (provider).'],
    sources: [{ title: 'Billing - FinOps API (v2beta1)', url: 'https://www.scaleway.com/en/developers/api/billing_finops', date: 'n/a' }],
  },
];
