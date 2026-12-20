# Cloud providers vs FOCUS 1.5 and AI tokenomics: a FiceCal v2 simulation

*20 December 2026. Evidence checked on this date; every provider fact has a source in `providers/profiles.ts`. Reproduce with `npx vite-node simulations/providers/run-providers.ts`.*

## The short answer

**None of the six providers exports FOCUS 1.5 today, and none puts AI token detail (model, input vs output, cache read vs write) into its FOCUS export.** OVHcloud is closest (FOCUS 1.3, 2 MUST failures against 1.5). AWS and Microsoft are on 1.2 (3 and 4). Google Cloud's 1.2 export is still in preview with more gaps (11). Alibaba Cloud is on a 1.0 invitation-only preview (11, and its own docs say it "cannot be used for reconciliation"). Scaleway has no FOCUS export at all. So FiceCal v2 can already do most of its **cloud FinOps** work on AWS, Azure and OVHcloud data, but almost none of its **AI tokenomics** work from any provider's bill. The tokenomics screens (Use-Case Check, Big-T, cache efficiency) still work from typed-in numbers, not from the bill.

## How the simulation works

Think of it as a "driving test" for each provider's billing file, using FiceCal as the examiner:

```
 provider facts (docs)        FOCUS spec (GitHub tags v1.0 … v1.5)
        │                                │
        ▼                                ▼
 which version? which columns null? ─► build a file with exactly that provider's columns,
                                       filled from FiceCal's conformant 1.5 sample
                                                    │
                                                    ▼
                          FiceCal's real pipeline: header check, row checks,
                          the 1.5 requirements-model rules (CostAndUsage), token metrics
                                                    │
                                                    ▼
                          MUST failures  +  which FiceCal features work
```

It is a **best case**: values FiceCal's sample gets right stay right, so a provider only loses points for columns its FOCUS version does not have and for columns it documents as null. Real files can only do worse. The column lists come from the FOCUS_Spec repository at tags v1.0, v1.2, v1.3, v1.4 and v1.5 (43, 57, 65, 65 and 69 Cost and Usage columns).

## Scorecard against FOCUS 1.5

| Provider | FOCUS export today | Status | Missing 1.5 columns (Mandatory / Conditional / Recommended) | 1.5 MUST rules failed | FiceCal features that work (of 12) |
|---|---|---|---:|---:|---:|
| OVHcloud | 1.3 | Cost Center export, beta Dec 2026 | 0 / 6 / 0 | **2** | 8 |
| AWS | 1.2 | GA (Data Exports) | 2 / 11 / 1 | **3** | 7 |
| Microsoft Azure | 1.2 | Preview dataset; 1.4 announced | 2 / 11 / 1 | **4** | 6 |
| Google Cloud | 1.2 | Preview (BigQuery, pre-GA) | 2 / 11 / 1 | **11** | 5 |
| Alibaba Cloud | 1.0 | Invitation-only preview | 2 / 24 / 2 | **11** | 2 |
| Scaleway | none | FinOps API (raw charges, beta) | n/a | n/a | 0 |
| *Reference: full FOCUS 1.5* | 1.5 | what-if | 0 / 0 / 0 | 0 | 12 |

Why each one fails (MUST rules):

* **All 1.2 and 1.0 exports** miss `ServiceProviderName` and `HostProviderName`. These replaced `ProviderName`/`PublisherName`, which were removed in FOCUS 1.4, so this is a version gap, not a bug.
* **AWS, Azure, Google, OVHcloud**: no `InvoiceDetailId` (new in 1.5), so FiceCal cannot match usage to individual invoice lines.
* **Azure**: `CommitmentDiscountStatus` is empty, so FiceCal cannot tell used from unused reservation or savings-plan capacity. Microsoft's own report scores this dataset 94 %.
* **Google Cloud**: per Google's conformance tables, `ServiceCategory`, `ServiceSubcategory`, `ChargeFrequency`, `InvoiceIssuerName`, `BillingAccountName`, `ResourceType`, `SubAccountType` and `InvoiceId` are not provided, and "Purchase" and "Credit" charge categories are unsupported. *Lower confidence: this list comes from a summary of Google's tables, not verbatim text. Check it before citing.*
* **Alibaba Cloud**: `ConsumedQuantity`, `ConsumedUnit`, `ContractedCost`, `SkuId`, `SkuPriceId` and `PricingQuantity` are always null, and it has no commitment quantity, `SkuMeter` or `SkuPriceDetails` columns.
* **OVHcloud**: besides `InvoiceDetailId`, it lacks `AllocatedServiceName` (added in 1.5) while providing the other split-allocation columns.

## Which FiceCal v2 features each provider unlocks

Y = works, – = cannot work, ? = depends on data the provider does not document.

| FiceCal feature | AWS | Azure | Google | Alibaba | OVHcloud | Scaleway |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Spend by service category | Y | Y | – | Y | Y | – |
| List → contracted → effective savings | Y | Y | Y | – | Y | – |
| Commitment used vs unused | Y | – | Y | – | Y | – |
| Unit price check | Y | Y | Y | – | Y | – |
| Invoice reconciliation (InvoiceId) | Y | Y | – | – | Y | – |
| Line-level invoice match (1.5) | – | – | – | – | – | – |
| Contract commitment fulfilment (1.3+) | – | – | – | – | Y | – |
| Pricing-currency and credits view | Y | Y | Y | – | Y | – |
| **AI token metrics** (tokens, cost per 1M) | ? | ? | – | – | ? | – |
| **Cost by model and cache efficiency** (1.5 token keys) | – | – | – | – | – | – |
| **Who used it** (PrincipalId, RequesterDetails, 1.5) | – | – | – | – | – | – |
| Carbon per region | Y | Y | Y | Y | Y | – |

Note on Google: FiceCal only collects token rows whose `ServiceCategory` is "AI and Machine Learning". Google leaves that column empty, so even if Vertex AI tokens are in the file FiceCal would not see them. A fallback on `ConsumedUnit` would fix this on FiceCal's side.

## Tokenomics best practice: what the bills show

| Practice (Tokenomics Foundation terms, provisional) | AWS | Azure | Google | Alibaba | OVHcloud | Scaleway |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Token usage in the FOCUS bill | ? | ? | ? | No (quantity null) | ? | No FOCUS |
| Input vs output tokens separable | ? | ? | ? | No | ? | ? |
| Cache read vs write separable (cache cost efficiency) | ? | ? | ? | No | ? | ? |
| Model identifiable per row (`ModelId`) | ? | No (`SkuPriceDetails` null) | ? (no `SkuPriceDetails`) | No | ? | ? |
| Who or what made the request (1.5) | No | No | No | No | No | No |

"?" means the provider's FOCUS documentation does not say. AI usage often appears in providers' own non-FOCUS exports (for example AWS CUR or Azure's `x_SkuDetails` JSON), but **no provider documents the FOCUS 1.5 token keys** (`TokenDirection`, `TokenCacheAction`, `ModelId`). The Token Ledger tracker found "none" with a public FOCUS 1.5 commitment as of 20 October 2026. Without these keys nobody can compute, straight from the bill, the Tokenomics Foundation's core ladder (cost per token, then per task, then per outcome) or cache cost efficiency.

## What value each provider (and its customers) could get from FiceCal v2

| Provider | Value FiceCal adds today | What is missing, and what would unlock it |
|---|---|---|
| **OVHcloud** | Highest coverage: savings, commitments, contract fulfilment, invoice reconciliation, carbon. FiceCal's 620 Cost and Usage rules (1,249 across all FOCUS datasets) give OVHcloud an independent conformance report it does not publish yet. | `InvoiceDetailId` and `AllocatedServiceName` (two columns) for 1.5. AI Endpoints token detail in `SkuPriceDetails`. |
| **AWS** | Savings, commitment waste, unit-price check, invoice reconciliation on a GA export. FiceCal shows the 1.5 gap is small (3 MUST rules). | Move to 1.5 (`ServiceProviderName`, `HostProviderName`, `InvoiceDetailId`, `ContractApplied`). Put Bedrock token direction, cache and model into `SkuPriceDetails`. |
| **Microsoft Azure** | Savings, price check, invoices. FiceCal flags the empty `CommitmentDiscountStatus`, which hides reservation waste, the biggest money issue in its gap list. | Populate `CommitmentDiscountStatus` and `SkuPriceDetails` (the announced 1.4 work), then 1.5 token keys for Azure OpenAI/Foundry. |
| **Google Cloud** | Savings, commitments, price check, carbon. Strong fit with FiceCal's carbon data, which already uses Google's 2025 grid figures. | `ServiceCategory` (it breaks breakdowns and AI detection), `InvoiceId`, Purchase and Credit rows, then GA and Vertex AI token keys. |
| **Alibaba Cloud** | Spend by category and carbon only. FiceCal's checker documents why the preview is "for analysis only". | Quantities, SKU and price IDs, contracted cost, Used/Unused status, then a move from 1.0 to 1.5. |
| **Scaleway** | None directly. Customers need a converter from the FinOps API to FOCUS first. | A FOCUS export of any version. Even 1.0 would unlock spend, savings and carbon views. |

**The common gap is AI.** Every provider is closer to FOCUS 1.5 on classic cloud billing than on AI. FiceCal's biggest value for all six is therefore its tokenomics layer, which fills the gap with modelled inputs (Use-Case Check, Big-T, value claims) until bills carry token keys. It also gives FiceCal a clear way to show progress: re-run this test whenever a provider ships a new FOCUS version.

## Limits and honesty notes

* These are best-case file simulations from documentation, not tests of real customer exports. They can't find value errors a provider makes (wrong units, wrong signs).
* AWS's own conformance-gap report could not be located, so AWS has no simulated null columns: its score is the most optimistic.
* Google's gap list is lower confidence (see above). OVHcloud publishes no gap list, so its score is also optimistic.
* Sources are provider docs plus two secondary sources (The Token Ledger tracker, data checked 2026-10-20; a Cast AI blog, 2026-09-18). For the thesis, cite the provider pages and keep to sources no older than 10 years (all are 2025–2026).
* `FOCUS 1.5` was planned for ratification on 3 December 2026 (per the tracker). FiceCal implements the 1.5 tag of the FOCUS_Spec repository.

## Social simulation (MiroFish)

Compliance is checked above with rules, not with personas. MiroFish is better suited to the follow-up question: how provider FinOps teams, enterprise customers and the FinOps Foundation community might react to a public scorecard like this one. A seed pack is in `mirofish/providers/` and runs once the Zep and LLM keys are added.
