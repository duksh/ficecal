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
```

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
| Input-to-output ratio | Input ÷ Output tokens, by `ModelId` |

*Tests:* `tokenCost.test.ts` (7), `focusTokens.test.ts` (4).

**Open items (Phase 1):**

- Big-T demand forecasting: usage growth × agentic and reasoning multipliers × (1 − cache hit) × Jevons rebound.
- Reported vs booked value classification (VEST alignment).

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

*Tests:* `waRoi.test.ts` (3).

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

*Tests:* `carbon.test.ts` (4).

## 7. Scenario files — `scenario/scenario.ts`

A scenario is a JSON envelope containing:

- `schemaVersion` and `engineVersion`
- `title`, `createdAt` and `currency`
- `fx` (rate, date and source for each pair)
- `dataVersions` and `inputs`
- `previousHash` and `hash`

`hash` is the SHA-256 of the canonical JSON (sorted keys) of everything else. Chaining `previousHash` gives a simple tamper-evident history, which is the first step towards the Layer 5 audit trail.

*Tests:* `scenario.test.ts` (2).

---

## 8. v1 → v2 change log (for the thesis appendix)

| v1 | v2 | Reason |
|---|---|---|
| `TC = K·n^−α + c·n^β` | `TC = F + V(n)` | M1: total cost cannot fall with volume |
| β > 1 default | β = 1 default, fitted from data | M2: no evidence for default diseconomy |
| CUD = exponent × 0.96 | Coverage × discount with utilisation risk | M3: matches how commitments work and FOCUS |
| Single-point calibration | Assumption register + sensitivity (Phase 1) | M4 |
| Health score 0–100 | Layer KPIs with evidence labels | M5: uncalibrated composite |
| Premium mix × 0.6 | Explicit routing mix | M6: arbitrary constant, double counting |
| Currency label only | Currency + dated FX in scenario | M7 |
| Best/base/worst | Monte Carlo P10/P50/P90 (Phase 1) | M8 |
