# FiceCal v2: seed brief for a social simulation

This brief is the seed material for a MiroFish (OASIS) simulation. It describes a real, open-source tool and a set of simulated findings about it. The simulated findings are model outputs under stated assumptions, not observations of real organisations.

## What FiceCal v2 is

FiceCal v2 ("FinOps and Cloud Economics Calculator") is a free, open-source web tool published at duksh.github.io/ficecal/ as the research artefact of a Doctor of Business Administration study at the Open University of Mauritius. It runs entirely in the browser: no server, no analytics, and billing files are never uploaded. It follows two standards: the FinOps Foundation's FOCUS 1.5 billing data specification and the Tokenomics Foundation's provisional AI tokenomics terms.

Main screens:

- AI Use-Case Check: cost per token, per task and per successful outcome for an AI use case; model routing mix (for example 70 % small model, 30 % frontier model); prompt-cache cost efficiency; carbon per task; Big-T growth class of the workload (T(n), T(n·k), T(n·k·a), or T(∞) when multi-agent work has no hard stop); a demand forecast with a Jevons rebound setting, whose default is "no rebound".
- FOCUS Explorer: reads FOCUS 1.5 CSV or Parquet billing exports in the browser, checks them against 1,249 official FOCUS requirement rules, compares list, contracted and effective cost, and reconciles invoices and billing periods.
- Investment Case: Workforce-Adjusted ROI, which counts rework and uplift, not only headline savings.
- Value claims: a claim is "Booked" only if a ledger destination is named, the observed change is measured or sampled (not estimated), no more than 2 conversion steps rest on estimates, a quality floor is stated and Finance has attested it. Otherwise it is only "Reported".
- Model Lab: sensitivity (tornado), seeded Monte Carlo, sealed scenario files with SHA-256 hashes.
- Board pack: one-page A4 summary with a chained audit log.
- Expert review: the instrument used by an 8-person expert panel (content validity index, SUS usability score).

## Simulated behaviour at scale (FiceCal's own engine, 10 to 100,000 simulated organisations, 24 months)

1. Spend concentrates: the top 1 % of organisations hold about 35 % of AI token spend once the population is large. Small samples (under ~1,000 organisations) under-estimate this and vary a lot.
2. Price-hungry users take over: organisations that spend more when tokens get cheaper (rebound elasticity above 1) grow from 23 % to 36 % of spend in two years. Total spend grows faster than an "average organisation" model predicts.
3. After a 50 % price cut from a new model generation, total spend grew 7× (median) and in one run a single organisation ended with 99 % of all spend, because FiceCal's rebound curve has no ceiling.
4. FiceCal's default of "no rebound" shows 24-month spend about a third lower than the base case. After a price cut it makes half of committed organisations fall below commitment break-even (about 15 % of spend wasted), while with rebound almost no commitment is wasted.
5. Runaway multi-agent loops happen about 1.6 times per 1,000 organisations per month but are under 0.1 % of total spend, so they are invisible in aggregate dashboards.
6. When organisations copy the measurement habits of peers whose value claims were booked, booked value rises by about 60 %. Without that peer learning, the typical organisation books nothing.
7. The FOCUS Explorer processes about 31,000 billing rows per second; a 1-million-row file takes about 30 seconds and keeps about 100 MB in memory, growing with the number of AI token rows.

## People who would meet FiceCal

- FinOps practitioners and FinOps Foundation community members
- Cloud and platform engineers who build AI agents
- CFOs, financial controllers and auditors who must attest value claims
- AI product managers and heads of AI
- Procurement leads who negotiate AI commitments with model providers
- Sustainability officers who track carbon per task
- Academics and DBA examiners who assess the research
- Model providers' sales teams, who benefit from rebound (more usage when prices fall)
