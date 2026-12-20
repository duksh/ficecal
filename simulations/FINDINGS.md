# FiceCal v2 at scale: what emerges when usage grows

*Simulation report, 20 December 2026. Release tested: 2.0.0-panel.1 (develop @ 4b83a42). Nothing in `apps/web` or the review instrument was changed.*

## In one paragraph

We ran FiceCal v2's own engine for simulated populations of 10 to 100,000 organisations over 24 months, and pushed its FOCUS Explorer from 1,000 to 1,000,000 billing rows. Seven behaviours only appear at scale. The three that matter most for the thesis and the panel: (1) **the portfolio does not behave like the average organisation**: a few high-rebound users drive aggregate AI spend, and after a big price cut one simulated organisation can end up with most of the spend; (2) **FiceCal's default of "no rebound" (ε = 0) understates 24-month AI spend by about a third** under the base assumptions, and it flips the commitment story after a price cut; (3) **peer learning matters for value**: when organisations copy the measuring habits of peers who get value booked, booked value rises by about 60 %. On the tool side, the FOCUS Explorer keeps a steady ~31,000 rows/s, but its memory grows with every AI token row it reads.

## How the simulation works (simple version)

Think of a city of companies that all use FiceCal. Each company is an "agent" with its own size, AI design, habits and appetite for more AI when prices fall. Every simulated month, each agent:

```
 grow usage ──► pay for tokens ──► maybe a runaway agent loop ──► check its commitment ──► every quarter, file a value claim
   (Jevons)      (FiceCal price      (only if FiceCal says        (FiceCal's commitment      (FiceCal's Booked rule)
                  data, 3 routes)     T(∞): no hard stop)          maths)
                                             │                                                   │
                                             ▼                                                   ▼
                               peers see it and add guardrails                    peers see "Booked" and start measuring
```

Every cost number comes from FiceCal's engine (`tokenCostPerTask`, `classifyBigT`, `forecastDemand`, `evaluateCommitment`, `cacheCostEfficiency`, `summariseClaims`) and its price file (Claude Opus/Sonnet/Haiku 5.5 list prices, 19 Dec 2026). The **behaviour** settings (how big companies are, how often loops run away, how fast peers copy each other) are **illustrative assumptions**, listed in `scale/population.ts` → `ASSUMPTIONS`. Results are what-if evidence about the model, not forecasts about real firms.

Runs: 30 seeds for N ≤ 1,000, 10 for 10,000, 3 for 100,000; six scenarios at N = 10,000 with the same 5 seeds each (paired comparison). Whole study runs in about 20 seconds on one CPU.

## Behaviours that emerge with scale

### 1. Heavy tails take over: small samples hide the "whales"

| Agents (N) | Top 1 % share of month-24 spend (median) | Spread across seeds (min–max) |
|---:|---:|---:|
| 100 | 21 % | 12–62 % |
| 1,000 | 28 % | 20–47 % |
| 10,000 | 34 % | 30–44 % |
| 100,000 | 35 % | 35–36 % |

Company sizes follow a long-tailed (lognormal) curve. With few agents you rarely meet the giant users, so concentration looks low and jumps around. Only from ~10,000 agents does the picture settle. **Implication:** an 8-person expert panel, or a pilot with a few teams, will systematically under-see concentration risk. FiceCal's Board pack totals are fine, but a "top spenders" view becomes essential at scale.

### 2. The portfolio is not the average organisation (Jevons composition drift)

* Base case, N = 100,000: aggregate token spend grows **2.07×** in 24 months. If every agent had the *average* rebound elasticity, the model would predict **1.96×**. The gap is small but it never closes as N grows: it is structural, not noise.
* Why: agents with rebound elasticity above 1 (they *spend more* when tokens get cheaper) start with 23 % of spend and finish with **36 %**. The portfolio slowly becomes dominated by its most price-hungry members, so its effective elasticity rises over time.
* Simple example: two teams each spend $100. Prices halve. Team A (ε = 0.5) now spends $71; team B (ε = 2) spends $200. The average ε is 1.25, which predicts $238 for the pair, but the real total is $271.

### 3. After a big price cut, one agent can swallow the portfolio

Scenario: a new model generation halves prices at month 7 (on top of −2 %/month).

| Scenario (N = 10,000, 5 seeds) | Spend m24 ÷ m1 (median, min–max) | Top 1 % share |
|---|---:|---:|
| Base | 2.04 (1.93–2.18) | 34 % |
| Price cut −50 % | **7.18 (2.77–141)** | **81 %** (51–99 %) |
| Price cut −50 %, no rebound (ε = 0) | 0.68 (0.65–0.70) | 33 % |

FiceCal's Jevons curve is constant-elasticity: tasks × (price factor)^−ε. That is a standard shape for *small* price changes, but it has no ceiling. After a cumulative 69 % price fall (×0.314), ε = 2 means 10× the tasks and ε = 3 means 32×. In one seed a single high-ε agent ended with 99 % of all spend. The engine also accepted a 10-year forecast with 3 × 10¹⁶ tasks a month without a warning (`results/engine-edges.json`). **Recommendation:** cap or saturate rebound (for example a ceiling such as "no more than X× today's tasks"), or warn when cumulative price change × ε goes beyond the range the elasticity was estimated on. The UI input has `min = 0` but no maximum.

### 4. FiceCal's default "no rebound" changes the answer

| N = 10,000 | Spend m24 ÷ m1 | Committed agents below break-even at m12 | Commitment waste ÷ spend at m12 |
|---|---:|---:|---:|
| Base (rebound varies by agent) | 2.04 | 0 % | 0.02 % |
| Default ε = 0 | 1.36 | 0.1 % | 0.2 % |
| Price cut −50 %, with rebound | 7.18 | 4.7 % | 0.8 % |
| Price cut −50 %, ε = 0 | 0.68 | **53 %** | **14.9 %** |

With FiceCal's default ε = 0, a halving of prices makes half of the committed agents fall below break-even utilisation and wastes ~15 % of spend on unused commitment. With realistic rebound, extra usage soaks up the commitment and waste nearly disappears. So the default is **not neutral**: it is optimistic about spend growth and pessimistic about commitment risk at the same time. **Recommendation:** show both cases side by side, or ask for ε explicitly before showing commitment advice, and document the default in `docs/model-spec.md`.

### 5. Runaway agent loops are common but invisible in totals

* About **1.6 runaway incidents per 1,000 agents per month**, rising linearly with N (37 → 372 → ~3,800 over 24 months for 1k → 10k → 100k agents).
* Yet incidents are **below 0.1 % of portfolio spend**, because each is capped by provider rate limits. An aggregate dashboard will never show them; only per-agent or per-workload anomaly views will.
* T(∞) workloads (multi-agent, no hard stop) fall from 19.5 % to 11.6 % of agents in 24 months. Peer contagion (copying guardrails after a neighbour's incident) only lowers that to 11.6 % from 12.1 %: most improvement comes from agents fixing themselves. Under these assumptions "learn from peers' incidents" is a weak lever compared with a default hard stop.

### 6. Value realisation: averages lie at small N, and peer learning is a strong lever

| | Portfolio realisation (booked ÷ reported) | Median agent |
|---|---:|---:|
| N = 10 (30 seeds) | 13 % (range 1–44 %) | 13 % |
| N = 100,000 | 16 % | 13 % |
| N = 10,000, no peer learning | 10 % | **0 %** |

* At small N the portfolio figure swings wildly because a few large claims dominate it. FiceCal shows realisation as one number; at scale the portfolio and median-organisation numbers differ, so it is worth showing both.
* When agents copy measurement habits from peers whose claims get booked, the share measuring or sampling (not estimating) doubles from 40 % to 80 %, and portfolio realisation rises from 10 % to 16 % (about +60 %). Without peer learning, the *typical* organisation books nothing. This is the kind of social behaviour that MiroFish is designed to explore with richer agents (see below).

### 7. FOCUS Explorer at data scale

| Rows | Text size | Time | Rows/s | Memory kept after the report |
|---:|---:|---:|---:|---:|
| 1,000 | 0.7 MB | 0.06 s | 17,900 | 1.6 MB |
| 100,000 | 67 MB | 3.3 s | 30,800 | 13.9 MB |
| 1,000,000 | 669 MB | 31 s | 31,800 | 102 MB |

Same code as the browser's Web Worker, in Node 22 on one core. Throughput is flat (good: the CSV path really streams). Memory grows linearly because the aggregator keeps **every AI token row** (`FocusAggregator.tokenRows`, roughly 250 bytes each) until the end. A 10-million-row enterprise month would need roughly 1 GB in the browser tab and ~5 minutes. **Recommendation:** fold token statistics into running totals per model and direction, as the cost totals already are. Two smaller notes: the price check stops at the first 50,000 price groups (FiceCal says so on screen, but in a date-sorted file that means early months only), and the Parquet reader decodes one whole row group at a time.

Not a problem: plain floating-point sums over 1,000,000 money values drift by 0.00015 currency units on a total of ~500 million.

### Engine edge found on the way

`breakEvenClients` with a scale exponent other than 1 scans clients one by one up to 1,000,000 and then answers `null` ("not reachable"). With β = 0.999, F = 5 m, v = 20, ARPU = 22 it says "not reachable", although break-even is at 2.18 million clients. The web app does not call it today, so the panel release is not affected, but MCP or API users would be. **Recommendation:** use bisection, or report "beyond the 1,000,000 search limit" instead of `null`.

## What this means for the DBA

* These are **model-behaviour findings** (what FiceCal's rules imply when many organisations use them), which fit Objective 3's evaluation of the artefact. They are not empirical claims about real organisations and should be reported as simulation evidence, separate from the expert panel's data.
* Findings 3 and 4 are good material for the panel's open questions ("Is constant-elasticity rebound acceptable? What default should FiceCal use?").
* No change was made to the frozen 2.0.0-panel.1 screens. The recommended fixes can be scheduled after the panel.

## MiroFish (social simulation) status

MiroFish (duksh/mirofish, built on CAMEL-AI's OASIS) simulates people on social platforms, so it answers a different question: how practitioners, CFOs and engineers might *react to and spread* FiceCal at scale. A ready-to-upload seed pack is in `simulations/mirofish/`. It could not run in this environment because MiroFish needs an LLM API key and a Zep Cloud key, and neither the default LLM host nor the Zep host is allowed by the network settings. See `simulations/mirofish/README.md` for the two ways to run it.

## Reproduce

```bash
npm ci
npx vite-node simulations/scale/run-population.ts          # sweep + scenarios, ~20 s
node --expose-gc node_modules/.bin/vite-node simulations/scale/focus-load.ts 1000 100000 1000000
npx vite-node simulations/scale/engine-edges.ts
```

Results land in `simulations/results/*.json`. Seeds are fixed (20261220 + i), so numbers repeat exactly.
