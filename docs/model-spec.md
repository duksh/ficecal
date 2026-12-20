# FiceCal v2 — Model Specification

*Version 0.1.0 (engine 0.1.0), 19 December 2026. Status: draft for review by DK and the DBA supervisor.*

This document is the single source of truth for every formula in FiceCal v2.
Each section names the engine file that implements it and the test that proves it.
It is written so it can be lifted into the thesis (Chapter: artefact design, or an appendix).

**Evidence labels** are used throughout:

| Label | Meaning |
|---|---|
| **cited** | Peer-reviewed source or official specification |
| **practitioner** | Industry body or vendor documentation |
| **assumed** | Modelling assumption with no source yet |
| **user** | Supplied by whoever runs the scenario |

---

## 1. Design rules

1. **Pure functions only.** The engine has no UI, no network and no randomness unless a seed is passed. The same inputs always give the same outputs.
2. **No hidden defaults.** A default value lives in `packages/data/assumptions.json` with an evidence label. If no defensible default exists, there is no default (for example, energy per AI task).
3. **Every result is reproducible.** Scenarios are saved with the engine version, data versions, FX rates and a SHA-256 hash (§7).
4. **FOCUS 1.5 vocabulary.** Cost data uses FOCUS column names and the four FOCUS cost metrics.

---

## 2. Core unit economics — `core/unitEconomics.ts`

```
TC(n) = F + V(n)
V(n)  = v · n_ref · (n / n_ref)^β          β = 1 by default (linear)
Cost per client     = TC(n) / n
Minimum price       = TC(n)/n · (1 + m)
Contribution margin = ARPU − V(n)/n
Break-even          = min n such that ARPU·n ≥ TC(n)
                      (closed form F / (ARPU − v) when β = 1)
```

**Worked example.** F = €10,000/month, v = €20/client, ARPU = €70 → break-even = 10,000 / 50 = **200 clients**.

**Correction of v1 (findings M1 and M2).** v1 used `TC(n) = K·n^−α + c·n^β` with a default β > 1:

- The first term makes the *total* development cost fall as clients grow. `unitEconomics.test.ts` demonstrates this with `legacyV1TotalCost`.
- The default super-linear infrastructure (β > 1) had no cited source.

v2 keeps β as a parameter. It should be **fitted from the user's own FOCUS history** in Phase 1, with the fit quality shown, rather than assumed.

*Tests:* `unitEconomics.test.ts` (7).

## 3. Commitment discounts — `core/commitments.ts`

```
covered          = min(U, C)
effective cost   = C·(1 − d) + max(0, U − C)
savings          = U − effective cost
coverage         = covered / U
utilisation      = covered / C
break-even utilisation = 1 − d
```

where U is eligible usage at on-demand rates, C is the commitment (on-demand equivalent) and d is the discount rate.

**Worked example.** U = 1,000, C = 800, d = 30% → cost 760, savings 240, coverage 80%. If U drops to 500, cost is 560 and savings are **−60** (over-committed).

**FOCUS mapping.** Covered rows have `PricingCategory = "Committed"` and a `CommitmentDiscountId`. The commitment itself is described in the Contract Commitment dataset. An upfront purchase appears in **BilledCost** in the month it is paid and is spread over the term in **EffectiveCost** (`amortiseUpfront`).

**Correction of v1 (M3).** v1 used `g·c·n^(β·0.96)`. That has no commitment, no utilisation and no risk.

*Tests:* `commitments.test.ts` (4).

## 4. AI economics — `ai/tokenCost.ts`, `ai/focusTokens.ts`

The ladder (Tokenomics Foundation, 2026, *provisional*):

```
cost per TOKEN  → cost per TASK → cost per OUTCOME → value (reported vs booked)
```

### 4.1 Cost per call and per task

```
cost/call = (in_uncached·p_in + cache_read·p_read + cache_write·p_write
             + output·p_out + reasoning·p_reason) / 1e6
cost/task = callsPerTask × Σ_routes share_r × cost/call_r        (Σ share_r = 1)
cache hit rate = cache_read / (in_uncached + cache_read + cache_write)
prompt cost            = (in_uncached·p_in + cache_read·p_read + cache_write·p_write) / 1e6
uncached-equivalent    = (in_uncached + cache_read + cache_write) · p_in / 1e6
cache cost efficiency  = 1 − prompt cost / uncached-equivalent          (null if no input)
```

- **Cache cost efficiency** comes from the Tokenomics Foundation *AI Tokenomics Prompt Cache Explainer* (Release Candidate 1, 2026, *provisional*). 0 is break-even. A negative value means cache writes (billed at a premium, e.g. 1.25× input for a 5-minute cache on Anthropic) cost more than the cheap reads save. A high hit rate alone cannot reveal this.
- In the Use-Case Check, a missing cache-write price means writes are billed at the normal input price (providers with implicit caching charge no write premium). When efficiency is below 0 the check suggests a "cache loses money" action, costed by moving the writes back to normal input.

- Token types follow FOCUS 1.5 `SkuPriceDetails.TokenDirection` (Input, Output) and `TokenCacheAction` (Read, Write, Uncached, Other).
- Reasoning tokens default to the output price but are tracked separately, because users never see them.
- `callsPerTask` is the **agentic multiplier**: one user request can trigger several model calls.

### 4.2 Total Cost of AI (TCA) per task

There are two ways to calculate it:

- **Preferred:** token cost plus explicit components (orchestration, retrieval, evaluations, guardrails, human review and so on).
- **Fallback:** token cost ÷ token share of TCA. The default share is 0.20, with a range of 0.10–0.25 (practitioner, Tokenomics Foundation, provisional).

### 4.3 Cost per outcome

```
cost per outcome = TCA per task / success rate
blended with human fallback = TCA per task + (1 − s) · human cost per task
```

### 4.4 Worked example (plan §4.3)

The scenario has 6 calls per task. Each call uses 1,200 uncached input tokens, 1,800 cached input tokens, 400 output tokens and 800 reasoning tokens. Prices are $3 (input), $0.30 (cached read) and $15 (output) per million tokens.

| Step | Result |
|---|---|
| Token cost per task | **$0.1328** |
| TCA at a 20% token share | $0.664 |
| Cost per resolved outcome (85% success) | **$0.781** |

### 4.5 FOCUS-derived metrics

These metrics filter to rows where:

- `ChargeCategory = "Usage"`
- `ServiceCategory = "AI and Machine Learning"`
- `ConsumedUnit` is a token unit (provider-defined in FOCUS 1.5, matched by pattern)

| Metric | Formula |
|---|---|
| Effective cost per 1M tokens | `SUM(EffectiveCost) × 1e6 / SUM(ConsumedQuantity)` |
| Cache hit rate | Read ÷ all Input tokens |
| Cache cost efficiency | 1 − Σ input `EffectiveCost` ÷ Σ (input tokens × that model's Uncached input unit cost); models with no Uncached input rows are skipped |
| Input-to-output ratio | Input ÷ Output tokens, by `ModelId` |

**Price catalogue (M6).** `packages/data/model-prices.json` holds list prices per 1M tokens, copied by hand from each provider's official pricing page, each with `asOf` and `source`. It holds list prices only: no batch, priority or negotiated discounts. On 2026-12-19 it covers Anthropic (Claude API, direct) and Google Cloud (Vertex AI, Gemini, global endpoint, standard tier). OpenAI pricing could not be retrieved from the build environment and is listed under `notIncluded`. In the Use-Case Check the user can fill prices from the catalogue. The evidence label then becomes *practitioner*, and any entry older than 60 days shows a warning. A comparison table gives the token cost per task on every catalogue model with the user's token mix. It warns that tokenizers differ: Anthropic notes that Claude 4.7 and later produce about 30% more tokens for the same text. For that reason FiceCal compares cost per task, not price per token.

*Tests:* `tokenCost.test.ts` (10), `focusTokens.test.ts` (6), `apps/web/test/useCase.test.ts` (cache cost efficiency: 3), `apps/web/test/prices.test.ts` (3).

### 4.6 Big-T class and demand forecast — `ai/bigT.ts`

Source: Neff, D. (2026), *Big-T Notation: A Framework for Token Efficiency*, Tokenomics Foundation (*provisional*; the paper says Big-T "is not a formal mathematical system"). n = tasks, k = model calls per task per agent, a = agent depth.

| Class | FiceCal rule | Foundation's fix |
|---|---|---|
| T(1), T(log n) | not inferred; shown as design targets | cache and precompute; filter retrieval |
| T(n) | a = 1 and k ≤ 1 | right-size the model |
| T(n·k) | a = 1 and k > 1 | compose tool pipelines; instrument hidden k |
| T(n·k·a) | a > 1 with a hard stop | bound depth; circuit breakers and budgets |
| T(∞) | a > 1 and no hard stop | hard termination conditions, always |

Total calls per task = k × a (the Use-Case Check's `callsPerTask` is k; `agentDepth` defaults to 1, so older scenarios are unchanged).

```
price factor_m  = (1 + price change)^(m−1)
tasks_m         = tasks_1 · (1 + growth)^(m−1) · price factor_m^(−rebound)
token spend_m   = tasks_m · token cost per task · price factor_m
total AI cost_m = token spend_m + tasks_m · non-token cost per task   (non-token cost held fixed)
```

The rebound term is a constant-elasticity demand curve for the Jevons effect: 0 = none, 1 = token spend flat as prices fall, > 1 = spend rises. Defaults: growth 5 %/month, price change 0, rebound 0, 12 months (all *assumed*). With sub-agents and no hard stop the check puts "add a hard stop" first in *What to do next*.

*Tests:* `bigT.test.ts` (9), `apps/web/test/useCase.test.ts` (Big-T: 4), `UseCaseCheck.test.tsx` (1).

### 4.7 Value claims — `value/valueClaim.ts`

Source: Tokenomics Foundation, *Classifying and Measuring Realized Value from AI* (Release Candidate 3, 2026-12-09) and *VEST Schema* v0.3 (Value.ValueStatus Reported or Booked; attestor and date required to book). Both *provisional*.

```
OBSERVE  gross  = change per unit × volume                (unit, provenance, Quality Floor)
NET      net    = gross − missed floor − cost created − harm from misses
CONVERT  value  = net × conversion rate                   (hops, estimated hops)
BOOK     destination ∈ {new revenue, revenue retained, spend removed, spend avoided, capital freed, none}
```

Ten outcome categories in three groups (Dollar, Labor, Intangible) follow the Foundation. A claim is **Booked** only if all of these hold, otherwise **Reported** with the reasons listed:

1. a destination other than *none*;
2. at most 2 estimated conversion hops (the Foundation names three estimation hops as the point to report rather than book, and sets no standard threshold);
3. provenance is measured or sampled;
4. a Quality Floor is stated;
5. Finance attestation: attestor and a date (VEST);
6. value > 0.

Summary: reported = Σ positive claim values; booked = Σ Booked values; share bookable = booked ÷ reported. Claims for the same outcome are alternative views (VEST), so users are told not to enter one outcome twice. Claims are saved inside the Investment Case scenario (`valueClaims`, full currency units a year) and shown on the Board pack; older files without claims are unchanged. The three example claims are illustrative; the first is the Foundation's code-review example (45 → 10 minutes, 8 minutes triage, 200 PRs a week) over a year.

*Tests:* `valueClaim.test.ts` (7), `board.test.ts` (claims: 2), `InvestmentCase.test.tsx` (1).

### 4.8 VEST evidence join — `value/vest.ts` (Evidence screen, provisional)

Source: Tokenomics Foundation, VEST Schema v0.3 (10 Dec 2026, early draft). Five CSV tables are read: CostAndUsage (or a FOCUS 1.5 Cost and Usage export, with the model taken from `SkuPriceDetails.ModelId`), Telemetry, Task, Outcome and Value.

- **Allocation.** Each cost row's `EffectiveCost` is shared across the telemetry rows in its Consumption Scope by `ActivityWeight`. A row is in scope when provider and billing account match, and so does every sub-account, resource and model the cost row names. Service name must also match when no resource is named. The telemetry period must lie inside `[ChargePeriodStart, ChargePeriodEnd)`; this is FiceCal's rule, because VEST leaves the time match open. Cost with no matching telemetry, or with zero total weight, is reported as unallocated and is not spread.
- **KPIs (VEST §4), per workload:**
  - workload cost = Σ allocated cost, `UNLINKED` and failed tasks included
  - CPQO = cost ÷ Σ `QualifiedOutcomeCount`, summed over all outcome entries, amendments included
  - cost per net outcome = cost ÷ Σ `NetOutcomeQuantity`; null when the net is ≤ 0 or the outcome units differ
  - scrap rate = (`UNLINKED` cost + cost of tasks whose summed `QualifiedTaskCount` is 0, or that never met their bar) ÷ cost
  - task yield = Σ qualified ÷ Σ attempted tasks, `UNLINKED` left out
  - outcome survival = Σ qualified ÷ Σ attempted outcomes
  - value realisation = Σ `RealizedValue` ÷ Σ `PlannedValue`, in the cost currency only
- **Lenses.** Value is totalled per `StakeholderRoleName` and unit, never across roles. ROI = (value − workload cost) ÷ workload cost, computed separately for Booked and Reported value, and only for value in the cost currency.
- **Booked check.** A `Booked` claim keeps that status only when all of these hold. Otherwise it counts as Reported, and the reasons are listed.
  - It has `ValueDestination`, `AttestorId`, `AttestorRoleName`, `AttestedDateTime` and `OutcomeCutoffDateTime`.
  - The attestor's role differs from the stakeholder role.
  - `RealizedValue` is set.
  - The latest outcome entry is `Settled`.
- **Other flags:**
  - `RealizedValue` while the outcome is Pending
  - `EvidenceId` without `EvidenceSystemName`
  - `RealizedValue` more than 0.5% away from (net outcome recorded by the cut-off × `ConversionMultiplier`)
- One billing currency per load. Mixed currencies are refused.

## 5. Workforce Transition Cost and Value — `wtcv/waRoi.ts`

Implements proposal F15 §4.3.7, Tables 1 and 2.

### 5.1 Formula

```
total cost   = platform build + run × years + severance + reskilling + upskilling + rework
total benefit = automation labour savings × realisation factor
              + avoided external hiring + augmentation uplift
WA-ROI       = (total benefit − total cost) / total cost
```

The realisation factor scales **only** the automation savings, as the Table 2 commentary implies.

### 5.2 Table 1 ratios

Augmentation ratio, Benefit Realisation Factor, Redeployment Rate and Reskilling per Automated Role are implemented. Entry-Level Pipeline Ratio needs time-series HR data and is deferred to Phase 3.

### 5.3 Reproduction of Table 2 — and a finding for the proposal

The golden test reproduces **every cell** of Table 2:

| | Naive view | Option A | Option B |
|---|---|---|---|
| ROI | 200% | 57% | 80% |
| ROI at 50% realisation | 50% | −22% | 53% |

It only reconciles if three values are added that the proposal text does not state:

| Implied value | MUR million | How derived |
|---|---|---|
| Rework, Option A | 19.0 | 115 − 60 platform − 36 severance |
| Rework, Option B | 6.0 | 83.25 − 60 − 9 − 6 − 2.25 |
| Augmentation uplift, Option B | 37.5 | 150 − 45 labour avoided − 67.5 avoided hiring |

The 50%-realisation row confirms the structure: Option B's automation savings are 45 (10 exits × 0.9 × 5 years), and halving them gives 53%.

**Recommendation for the proposal or thesis:** state the rework assumptions and the uplift base explicitly. The 10% uplift does not obviously produce 37.5. For example, 75 remaining FTE × 0.9 × 10% × 5 years = 33.75. An examiner recomputing Table 2 will look for these.

### 5.4 Break-even realisation and the Investment Case screen

`breakEvenRealisation` gives the share of planned automation savings needed for WA-ROI = 0:
r* = (total cost − avoided hiring − augmentation uplift) ÷ automation savings, floored at 0. With the Table 2 inputs:

| | Naive view | Option A | Option B |
|---|---|---|---|
| Break-even realisation | 33% (60 ÷ 180) | 64% (115 ÷ 180) | 0%: pays back even if no automation savings arrive (105 > 83.25) |

This is the board-level reading of Table 2. Option A is the most exposed to the realisation risk the proposal discusses, while Option B's return rests on redeployment and augmentation. Because of that, the augmentation value (implied as 37.5) deserves the closest evidence in the expert panel.

The web screen (`apps/web/src/screens/InvestmentCase.tsx`) has a realisation slider and an ROI-vs-realisation chart for all three views, and it reproduces every Table 2 cell (`apps/web/test/investment.test.ts`).

*Tests:* `waRoi.test.ts` (4).

## 6. Carbon — `carbon/carbon.ts`

```
operational kgCO2e = energy_kWh × PUE × grid_gCO2e_per_kWh / 1000
embodied kgCO2e    = operational × e / (1 − e)        (e = embodied share of total)
CFE method (approx.) uses grid × (1 − CFE)
```

**Data.** Google Cloud region grid intensity and CFE for 2025, from `GoogleCloudPlatform/region-carbon-info`, retrieved 2026-12-19 (`packages/data/gcp-region-carbon-2025.json`).

**Defaults.**

- PUE: 1.1 (assumed).
- Embodied share: 0 (off) until a cited embodied-carbon method is chosen.
- Energy per AI task: **no default**, because providers do not publish consistent per-token energy figures.

**Open items (Phase 1):**

- Choose and cite an embodied-carbon method.
- Add non-GCP regions and a Mauritius grid factor (source to be confirmed, for example Statistics Mauritius or CEB data).

**Web screen (M5).** The AI Use-Case Check has a *Carbon per task* panel (`apps/web/src/lib/carbon.ts`, `components/CarbonPanel.tsx`):

- gCO2e per task = `estimateCarbon` with energy per task in Wh ÷ 1000; per successful outcome = per task ÷ success rate (failed attempts used energy too); per month = per task × tasks.
- Energy per task stays empty until the user enters it. A button fills a *reference point*: calls × 0.24 Wh, the median Gemini Apps text prompt measured by Google including data-centre overhead (Elsworth et al., 2025, arXiv:2508.15734). Because overhead is inside that figure, the button also sets PUE = 1. It is labelled practitioner evidence and treated as a floor, since long agentic calls can use several times more.
- The same workload is ranked across all 2025 GCP regions; the screen names the lowest-carbon region and the % cut versus the chosen one. Default region africa-south1 (nearest to Mauritius).
- Not yet counted: embodied carbon and the human redo of failed tasks.
- The carbon inputs, including the energy source text, are stored in the sealed scenario file.

*Tests:* `carbon.test.ts` (4), `apps/web/test/carbon.test.ts`.

## 7. Scenario files — `scenario/scenario.ts`

A scenario is a JSON envelope containing:

- `schemaVersion` and `engineVersion`
- `title`, `createdAt` and `currency`
- `fx` (rate, date and source for each pair)
- `dataVersions` and `inputs`
- `previousHash` and `hash`

`hash` is the SHA-256 of the canonical JSON (sorted keys) of everything else. Chaining `previousHash` gives a simple tamper-evident history, which is the first step towards the Layer 5 audit trail.

*Tests:* `scenario.test.ts` (2).

## 7a. FOCUS 1.5 file analysis — `packages/focus`

**Column catalogue.** `src/spec/cost-and-usage-1.5.json` is generated from the official FOCUS specification repository (tag `v1.5`, commit 09d09ab, CC BY 4.0). It holds the 69 Cost and Usage columns: 21 Mandatory, 4 Recommended and 44 Conditional. For each column it records the data type, whether nulls are allowed, and the allowed values where the spec lists them.

**Reader.** A streaming RFC 4180 CSV parser reads the file in chunks inside a Web Worker, so the file never leaves the browser.

**Checks** (a practical subset of the spec, not certification):

- Header: are the Mandatory columns present, and are any names duplicated?
- Unknown names, with a hint for older FOCUS names (for example `ProviderName`, which was removed in 1.4), for wrong letter case, and for custom columns that lack the `x_` prefix.
- Rows: no nulls where the spec forbids them, and NumericFormat (no currency symbols, commas or `+`).
- Rows: Date/Time must be ISO 8601 UTC with `Z`, and JSON fields must parse.
- Rows: values must come from the allowed-values lists (ChargeCategory, PricingCategory, ServiceCategory and Subcategory, and others), and currencies must be ISO 4217 codes.

**Aggregation** is done separately for each `BillingCurrency`, because different currencies are never added together.

| Output | Formula |
|---|---|
| Spend totals | Σ EffectiveCost and Σ BilledCost over all rows |
| Cost comparison | Σ List, Contracted and Effective cost over **Usage rows**, excluding `ChargeClass = Correction` |
| Negotiated savings | List − Contracted |
| Commitment savings | Contracted − Effective (net of unused commitment) |
| Effective Savings Rate | (List − Effective) ÷ List |
| Commitment utilisation | Used ÷ (Used + Unused), using EffectiveCost by `CommitmentDiscountStatus` |
| Token metrics | §4.5, on Usage rows in "AI and Machine Learning" whose ConsumedUnit is tokens |

*Why Usage rows only?* FOCUS spreads a commitment purchase into the EffectiveCost of the usage it covers (the purchase row has EffectiveCost 0). If the Purchase rows were added as well, the commitment would be counted twice. Unused commitment appears as Usage rows with ListCost 0, so waste lowers the savings rate, which is correct. This follows the FOCUS 1.5 *Cost Comparison* supported feature: List vs Contracted shows negotiated savings, Contracted vs Effective shows commitment savings, and List vs Effective shows total savings.

*Tests:* `packages/focus/test` (22). These include every official FOCUS 1.5 AI example dataset (`ai_model_billing`, `ai_prompt_caching`), with expected values computed independently in Python, and the synthetic sample shipped with the app. The sample (`apps/web/public/samples/focus-1.5-sample.csv`, built by `scripts/make-focus-sample.mjs`) uses the spec's fictional providers and invented prices.

**Parquet (M7).** `packages/focus/src/parquet.ts` reads Apache Parquet with hyparquet and hyparquet-compressors. Both are pure JavaScript under the MIT licence, about 100 kB together, and are used instead of DuckDB-WASM, which would add tens of MB of WebAssembly. The file type is decided by its first four bytes (`PAR1`), not by its name. Each row group is read in turn. Each value becomes the text a CSV export would hold: timestamps become ISO 8601 UTC, and maps and structs become JSON. The values then pass through the same `FocusAnalyser`, so CSV and Parquet give identical reports. This is tested by converting every official example file and the app sample to typed Parquet (DOUBLE, TIMESTAMP, JSON, STRING, with several row groups) and comparing the reports (`packages/focus/test/parquet.test.ts`).

**Which dataset is this file? (Phase 2).** FOCUS 1.5 defines three datasets. The catalogues for Contract Commitment (30 columns) and SKU Price (23 columns) are generated by `scripts/gen-focus-dataset.mjs` from the same spec tag, and that script reproduces the Cost and Usage catalogue exactly. `detectDataset(header)` reads only the header row: `ContractCommitmentId` without `BilledCost` means Contract Commitment; `UnitPrice` and `SkuPriceId` without `BilledCost` means SKU Price; `BilledCost` or `EffectiveCost` means Cost and Usage; otherwise the dataset with the largest share of its Mandatory columns present wins. Each dataset is then checked against its own catalogue. SKU Price files are analysed as described below.

**Contract Commitment and fulfilment.** A Contract Commitment file lists the promises in a contract (for example "spend USD 13,000 in a year" or "use 2,500 million tokens this quarter"). Cost and Usage rows link to them through the `ContractApplied` JSON column. Following the FOCUS 1.5 Contract Commitment appendix:

| Output | Formula |
|---|---|
| Applied (Spend) | Σ `ContractApplied.Elements[].ContractCommitmentAppliedCost` for the commitment, in its BillingCurrency |
| Applied (Usage) | Σ `ContractCommitmentAppliedQuantity` in the commitment's unit |
| Fulfilled | Applied ÷ `ContractCommitmentCost` (or `ContractCommitmentQuantity`) |
| Elapsed | Share of the commitment period passed at the latest `ChargePeriodEnd` in the usage file |
| Projected | Applied ÷ Elapsed (straight-line run rate to period end) |
| Status | fulfilled (≥ 100%), behind (Fulfilled + 5 points < Elapsed), on-track, not-started, ended-short, no-data, not-measurable |

Amounts in another currency or unit are never added in; a note says how much was left out. Without a usage file, the screen lists the commitments and checks the file but cannot measure fulfilment. Tested against the three official `contract_commitment_scenario_*.csv` files and the app's linked samples (`packages/focus/test/contracts.test.ts`).

**SKU Price and the price check.** SKU Price is a *preview* dataset in FOCUS 1.5: the provider's price list. Each record is unique on ServiceProviderName, SkuPriceId, ContractId, SkuPriceEffectiveStart, PricingCurrency and UnitPriceType; a repeated key is reported as an error. A price applies from SkuPriceEffectiveStart (inclusive) to SkuPriceEffectiveEnd (exclusive), and an empty date is open-ended. PricingCurrency is held to ISO 4217 only when PricingCurrencyCategory is "Payable", because a provider's consumption currency (for example "Credit") is allowed (CurrencyFormat attribute).

| Output | Rule |
|---|---|
| Negotiated rate | A Contracted price in effect on the chosen date, against the List price (no ContractId) of the same SkuPriceId, currency, unit and quantity tier: discount = 1 − contracted ÷ list |
| Price change | Records of one offer (provider, SkuPriceId, ContractId, currency, unit, price type, tier) sorted by start date; a change is a new price at the next start date, a withdrawal is an end date with no successor. "Upcoming" = after the chosen date |
| Price check | For each Cost and Usage Usage row with a SkuPriceId: the single List (and Contracted) price with the same SkuPriceId, currency and unit in effect at ChargePeriodStart, compared with ListUnitPrice (and ContractedUnitPrice). Pricing-currency unit prices are used when the row has a different PricingCurrency |
| Difference | (charged − listed) × PricingQuantity, counted at the contracted price where both were compared, so one charge is not counted twice |

If several prices could apply (for example quantity tiers that share a SkuPriceId), the row is counted as "not compared" rather than guessed. Tolerance: 10⁻⁶ relative. The date defaults to the end of the usage data, or today without a usage file, and the user can change it. Tested against all ten official `sku_price_*` and `aura_web_rate_card_full` examples (both negotiated rates are 15% under list, as the spec states) and the app's linked samples (`packages/focus/test/skuPrices.test.ts`).

**Planned:** the official requirements-model rules.

## 7b. Sensitivity and Monte Carlo — `core/uncertainty.ts` (Model Lab)

- **Tornado (one-at-a-time):** each uncertain input is set to its low and then its high value while every other input stays at base. Bars are sorted by swing, |result(high) − result(low)|.
- **Monte Carlo:** in each run, every input is drawn from a triangular(low, base, high) distribution and the result is recalculated. The output gives P10, P50, P90, the mean, and the share of runs above a threshold (0: "pays back" or "saves money"). The generator is a seeded PRNG (mulberry32, default seed 20261219), so the same seed always reproduces the same figures for the thesis. Inputs are drawn independently; correlated assumptions would widen the spread (a known limitation, stated on screen).
- **Studies and ranges** are defined in `apps/web/src/lib/lab.ts`. Each range has an evidence label and a one-line reason. They are deliberately asymmetric where overruns are more common (platform cost +50% / −25%, realisation 40–100%). As a result, P50 can sit below the base case.
- **Reproducing a scenario:** the Model Lab loads a sealed scenario file, recomputes its SHA-256 fingerprint (§7) and reports whether it matches. It then runs the studies on that file's inputs.

With Table 2 inputs, **Option A's** WA-ROI is driven most by realisation, while **Option B's** is driven most by the augmentation value, followed by platform running cost (tested in `apps/web/test/lab.test.ts`). For the expert panel, this means the evidence needed differs by strategy.

*Tests:* `uncertainty.test.ts` (4), `lab.test.ts` (3), `ModelLab.test.tsx` (3).

## 7c. Expert review scoring — `research/evaluation.ts` (Activity 3)

The Expert review screen is the instrument for the proposal's Activity 3 panel (FinOps, ITSM, enterprise architecture and information security practitioners). Panellists rate each AAPGF layer on six criteria (relevance, rigour, completeness, FAIR alignment, security controls, FiceCal instantiation), confirm or contest the COSO category from proposal Table 4, place the two cross-cutting properties (security, WTCV), rate the five-layer structure, do four scripted tasks in FiceCal (the fourth, added in instrument 1.2.0, covers value claims; responses from 1.1.x simply have no answers for it) and answer the System Usability Scale. Nothing is sent anywhere: each panellist downloads a JSON file sealed with SHA-256 (as in §7), and the researcher loads all the files in the same screen.

- **Item content validity index (I-CVI):** on a 4-point scale, the share of experts who rate 3 or 4. "Can't judge" is left out of n (Yusoff, 2019).
- **Modified kappa (κ\*):** corrects I-CVI for chance agreement. With n experts of whom A agree, P_c = C(n, A)·0.5ⁿ and κ\* = (I-CVI − P_c)/(1 − P_c). Rated excellent ≥ 0.74, good 0.60–0.73, fair 0.40–0.59, poor below 0.40 (Almanasreh, Moles & Chen, 2019). The standard worked example (6 experts, 5 agree → κ\* 0.82) is a unit test.
- **Scale CVI (S-CVI/Ave):** the mean I-CVI over the five layers, per criterion; 0.90 or more is the usual target (Yusoff, 2019).
- **SUS:** 2.5 × (Σ odd items (x − 1) + Σ even items (5 − x)), 0–100; computed only for complete questionnaires. About 68 is average (Lewis, 2018).
- **Task ease:** a single 7-point ease question after each task. Each task also has one factual check question, so "finished" is backed by an observed answer.
- **Export:** long-format CSV (one row per expert and item) for R, SPSS or Excel. Free text that a spreadsheet would run as a formula is prefixed with an apostrophe.
- **Thesis tables (instrument 1.1.0):** Markdown tables A to E (I-CVI, κ\*, S-CVI/Ave, COSO, cross-cutting placement, tasks, SUS) with a decision per item: keep when I-CVI ≥ 0.78, otherwise revise. κ\* is reported beside it but does not decide: with 8 experts, 6 agreeing gives I-CVI 0.75 (revise) and κ\* 0.72 ("good"). The free-text answers follow, grouped by question and labelled only by participant code, for thematic analysis.
- **Decision sensitivity.** With n experts, the most who may disagree while an item is still kept is ⌊0.22·n⌋: 1 of 6 to 9, 2 of 10 to 13. A panel of 8 therefore tolerates one dissent per item.
- **Answer keys** for the three task checks are tested against what FiceCal actually shows (`reviewAnswerKeys.test.ts`), so a change to an example or sample cannot make a correct answer score as wrong.
- **Dry run.** `scripts/make-review-dryrun.ts` writes eight synthetic panellists (codes DRY-01 to DRY-08, sector "Synthetic dry run") with deliberate weak spots; `reviewDryRun.test.ts` checks the whole path from sealed files to thesis tables. These files are never panel data.

These results feed Activity 6, where the framework is weighed against alternatives by multi-criteria analysis within FEDS (vom Brocke, Hevner & Maedche, 2020).

*Tests:* `evaluation.test.ts` (8), `review.test.ts` (9), `reviewAnswerKeys.test.ts` (3), `reviewDryRun.test.ts` (4), `ExpertReview.test.tsx` (3).

## 7d. Board pack — `apps/web/src/lib/board.ts` (AAPGF Layer 5)

One page that answers the CFO's question "Is AI delivering value we can book, and are its risks controlled?" (plan §4.4). It adds no formulas: it loads sealed scenario files from the AI Use-Case Check and the Investment Case (or the worked examples), re-runs the same engine, and lays the results out for a board. It prints on one A4 page and can be downloaded as a standalone HTML file.

- **Which files count:** the newest file of each kind whose SHA-256 fingerprint verifies (§7). A file that fails verification is listed in the audit log but never feeds a figure.
- **Reported vs bookable value:** "reported" is the naive FinOps net value (automation savings minus platform cost); "bookable" is the chosen option's Workforce-Adjusted net value at the saved benefit realisation (§5). With Table 2: 120 vs 66.75 (Option B) MUR million.
- **Layer status** uses one rule throughout: **holds** if the test passes across the stated range, **depends on assumptions** if it passes for part of it, **does not hold** if it fails across it, and **not measured** when no scenario provides the figure. No composite score and no unsourced thresholds (v1 finding M5): the only limits are the board's own policy inputs, labelled "Your input".

| Layer | Test |
|---|---|
| L1 Agentic AI governance | Sponsor attests three controls (autonomy and reviewer, tested escalation, FAIR bias assessment): all, some, none. Context: break-even success rate = AI cost per task (high case) ÷ human cost per task, since AI + (1 − s)·human = human ⇔ s = AI/human. |
| L2 Cloud-enabled delivery | Payback range (§ Use-Case Check) against the board's payback limit. |
| L3 AI-enhanced FinOps loop | Monthly saving across the token-share range (the Use-Case Check verdict). |
| L4 Sustainability and compliance | Carbon per month against an optional board budget; without a budget it shows "measured, no target". |
| L5 Executive accountability | WA-ROI of the proposed option is positive at 50% realisation (holds) or only at the saved realisation (depends). |

- **Audit log:** scenario versions are sorted by save time and chained: c₀ = SHA-256("ficecal-board-pack-v1"), cᵢ = SHA-256(cᵢ₋₁ ‖ fingerprintᵢ). The last value is the **pack fingerprint**: altering, removing or adding any version changes it, so a board can confirm it saw the evidence that was reviewed. A file's `previousHash` is shown as "follows earlier version" when that version is in the pack, or flagged when it is missing.

*Tests:* `board.test.ts` (7), `BoardPack.test.tsx` (3).

---

**VEST evidence in the pack.** The Evidence screen saves a sealed file (`inputs.screen = 'vest-evidence'`, holding the five VEST tables). The pack re-runs §4.8 on the newest verified one:
- Layer 3's KPI adds cost per qualified outcome and scrap rate per workload. With no Use-Case Check loaded, Layer 3 is "measured, no target", because there is no human baseline to compare with.
- Layer 5's KPI adds how many value claims hold as Booked.
- The pack lists booked and reported value per workload and stakeholder role, never added across roles.
- Statuses still follow the rules above; evidence adds figures, not new thresholds.

## 7e. Official FOCUS rules — `packages/focus/src/rules.ts`

**Source.** The FOCUS 1.5 requirements model (`specification/requirements_model/releases/1.5`, spec repo tag v1.5, commit 09d09ab, CC BY 4.0). `scripts/gen-focus-rules.mjs` keeps the 1,249 Active rules reachable from the Cost and Usage (790), Contract Commitment (220), Invoice Detail (191) and Billing Period (48) dataset roots. The model has no SKU Price rules. ISO 4217 codes for `CheckNationalCurrency` come from the FinOps Foundation's focus_validator (MIT, commit a144735).

**Semantics** (mirroring focus_validator's DuckDB SQL):
- A rule has a Requirement and an optional row Condition. Composite rules are an AND of other rules; they pass their Condition and their applicability gates (e.g. `IncludesRegions`) down to their leaves.
- An empty cell is null. Value comparisons ignore nulls (SQL three-valued logic); null rules are explicit (`CheckValue(col, null)`). Numbers compare by value.
- Row checks run while the file streams; `CheckDistinctCount` keeps one small set per group (cap 200,000 groups); `ColumnPresent` reads the header.
- Not run: Dynamic rules (need human judgement), `MAY` rules (nothing to break), `CheckJSONSchema`, and any rule whose columns are absent. Each is listed with its reason.
- `UnitFormat` is the validator's five patterns written as code (linear time), not one regular expression.
- Severity: MUST / MUST NOT = error; SHOULD / SHOULD NOT / RECOMMENDED = warning.

**Applicability.** Every rule is run; the user ticks which conditions their billing includes, and rules gated on unticked conditions read "not applicable". FiceCal pre-ticks a condition when the file has a column whose rules are gated on it; a gate on the whole dataset (Contract Commitment → `IncludesContractCommitments`; Invoice Detail and Billing Period → `IncludesPayableInvoices`) always holds.

**Validation.** All 8 official Cost and Usage example files pass every rule FiceCal can run (≥150 checked each). Running the model on FiceCal's own sample found 10 real gaps (commitment columns, pricing fields that must be null without a SkuPriceId, credit costs, unit format), now fixed.

**Finding (model vs text).** Rule `CCT-ContractCommitmentFulfillmentInterval-C-003-M` lists "Semi-Annually", "Annually", "Total Term"; the column definition (since 1.4) and the official Contract Commitment examples use "Semi-Annual", "Annual", "Full Period", and the model's own rule C-004-C already uses "Full Period". The FOCUS Working Group has an open errata item for it, [FOCUS_Spec #2927](https://github.com/FinOps-Open-Cost-and-Usage-Spec/FOCUS_Spec/issues/2927) (opened 13 Dec 2026, 1.5 errata tracker #2849). FiceCal runs the rule as published, with a note, until the model is corrected.

**Limits.** This is FiceCal's reading of the model, not a certification; the official validator is the reference.

## 7f. Invoices and billing periods — `invoices.ts`, `billingPeriods.ts`

**Datasets.** FOCUS 1.5 Invoice Detail (22 columns, one row per invoice line) and Billing Period (6 columns, one row per issuer and period). Detection: `BillingPeriodStatus` without `BilledCost` → Billing Period; `InvoiceIssueStatus` or `PaymentTerms` without `EffectiveCost` → Invoice Detail. Both run the same header, value and official-rule checks as the other datasets (`datasetReader.ts`).

**Invoice reconciliation** (FOCUS supported feature "Invoice Reconciliation"). Join on InvoiceIssuerName + InvoiceId, per BillingCurrency. Both sides are summed first, because the grains differ:

  invoiced(i, c) = Σ BilledCost over Invoice Detail lines of invoice i in currency c
  usage(i, c)    = Σ BilledCost over Cost and Usage rows with InvoiceId i in currency c
  difference     = invoiced − usage; "matches" when |difference| < 0.005

Result per invoice: matches, differs, only on the invoice, only in usage, or voided (InvoiceIssueStatus = Voided, left out of the match). Cost and Usage rows with no InvoiceId are reported as "not invoiced yet". An invoice whose ReferenceInvoiceId differs from its InvoiceId is shown as adjusting that invoice.

**Finality.** A period with BillingPeriodStatus = Closed is final; Open is preliminary; a period missing from the file is unknown. Join on InvoiceIssuerName + BillingPeriodStart (compared as instants).

  final share(c) = Σ usage BilledCost in Closed periods ÷ Σ usage BilledCost, per currency

Warnings: a Closed period that still has Open invoices, and a period in the usage or invoice data that the Billing Period file does not list.

**Validation.** The 3 official Invoice Detail examples pass every rule FiceCal can run (91 each); scenario 3's INV-FEB is found to adjust INV-JAN. The spec has no Billing Period examples, so FiceCal's synthetic sample is the test (25 rules, all pass). The Cost and Usage sample now carries InvoiceId and InvoiceDetailId, as rule `CAU-CostAndUsage-D-098-C` requires once payable invoices are included. The sample invoice for October carries a USD 100 support line that the usage file does not, so reconciliation has a difference to find.

## 8. v1 → v2 change log (for the thesis appendix)

| v1 | v2 | Reason |
|---|---|---|
| `TC = K·n^−α + c·n^β` | `TC = F + V(n)` | M1: total cost cannot fall with volume |
| β > 1 default | β = 1 default, fitted from data | M2: no evidence for default diseconomy |
| CUD = exponent × 0.96 | Coverage × discount with utilisation risk | M3: matches how commitments work and FOCUS |
| Single-point calibration | Assumption register + tornado sensitivity (Model Lab) | M4 |
| Health score 0–100 | Layer KPIs with evidence labels | M5: uncalibrated composite |
| Premium mix × 0.6 | Explicit routing mix | M6: arbitrary constant, double counting |
| Currency label only | Currency + dated FX in scenario | M7 |
| Best/base/worst | Seeded Monte Carlo P10/P50/P90 (Model Lab) | M8 |
| No carbon in the AI calculator | Carbon per task, per outcome and per month, with dated GCP region data and a region comparison | AAPGF Layer 4 |
| No contract tracking | FOCUS 1.5 Contract Commitment dataset with fulfilment pace per commitment | FOCUS 1.5 supported feature; AAPGF Layer 2 governance |
| No price list | FOCUS 1.5 SKU Price dataset: negotiated rates, price changes, and a check of charged unit prices against the price list | Invoice reconciliation; AAPGF Layer 2 governance |
| No evaluation instrument | Expert review screen: I-CVI, modified kappa, S-CVI/Ave, SUS and task checks, with sealed answer files | DBA Activity 3 expert panel |
| Health score 0–100 on the dashboard | Board pack: AAPGF layer statuses with stated rules, reported vs bookable value, evidence labels and a hash-chained audit log | AAPGF Layer 5; plan §4.4 |
| No conformance check against the standard | 1,249 official FOCUS 1.5 requirements-model rules run in the browser, with applicability conditions the user declares | FOCUS 1.5 requirements model; artefact validity |
| No link between invoices and usage | FOCUS 1.5 Invoice Detail and Billing Period datasets: invoice reconciliation against usage, and how much spend is in closed, final periods | FOCUS supported feature Invoice Reconciliation; AAPGF Layer 2 governance |
