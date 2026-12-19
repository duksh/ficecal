# FiceCal v2

**FinOps and Cloud Economics Calculator, rebuilt as a FOCUS 1.5-native decision lab for AI-era FinOps.**

FiceCal v2 is the research artefact for the DBA study *"Implementation of a Framework to Enhance Productivity within Businesses through Agentic AI"* (Open University of Mauritius). It operationalises the Agentic AI Productivity and Governance Framework (AAPGF).

FiceCal v1 remains live at <https://duksh.github.io>.

> Status: **Phase 1 preview.** Engine + web app with the AI Use-Case Check, the FOCUS Explorer and the Investment Case (Workforce-Adjusted ROI) and the Model Lab (sensitivity, Monte Carlo, scenario verification). Live at <https://duksh.github.io/ficecal/> (deployed from `develop`).

## What's here

```
packages/engine   Pure TypeScript calculation engine (no UI, no network), fully unit-tested
  core/           unit economics (fixed + variable), commitment discounts, evidence labels
  ai/             cost per token → task → outcome, routing mix, FOCUS 1.5 token metrics
  wtcv/           Workforce-Adjusted ROI (reproduces proposal Table 2)
  carbon/         operational + embodied kgCO2e, region comparison
  scenario/       versioned, SHA-256-sealed scenario files
packages/focus    FOCUS 1.5 column catalogue (from the official spec), streaming CSV reader, checks, cost comparison
apps/web          Vite + React web app (no analytics, no server); FOCUS files are analysed in a Web Worker, never uploaded
scripts/          make-focus-sample.mjs builds the synthetic FOCUS sample file
packages/data     Reference data, each file with source + date (Google 2025 grid carbon, assumptions)
docs/             Model specification, architecture decisions
```

## Run it

You need Node.js 20 or later.

```bash
npm install
npm run check      # type-check + run all tests
npm run test:watch # re-run tests as you edit
npm run dev        # run the web app locally at http://localhost:5173/ficecal/
```

## Key documents

- [Model specification](docs/model-spec.md): every formula, worked examples, and what changed from v1.
- [ADR 0001: architecture](docs/adr/0001-architecture.md)
- [Security policy](SECURITY.md)

## Standards followed

- **FinOps Foundation, FOCUS 1.5**: <https://focus.finops.org/docs/specification/v1-5/>
- **Tokenomics Foundation** (Linux Foundation project), AI tokenomics terms and metrics. These are provisional, Draft or RC: <https://www.tokeneconomics.com/>

## Author

Duksh Koonjoobeeharry. FinOps and AWS/GCP cloud solution developer, DBA researcher.
