# Simulations

Scale simulations of FiceCal v2. Nothing here is imported by the web app, so the frozen panel release is unaffected.

- `FINDINGS.md`: the report (start here).
- `scale/population.ts`: agent-based simulation of N organisations using FiceCal's engine; `scale/run-population.ts` runs the sweep and scenarios.
- `scale/focus-load.ts`: FOCUS Explorer data-scale test (1,000 to 1,000,000 rows).
- `scale/engine-edges.ts`: engine behaviours at large numbers.
- `PROVIDERS.md` + `providers/`: FOCUS 1.5 and tokenomics readiness of AWS, Azure, Google Cloud, Alibaba Cloud, OVHcloud and Scaleway, simulated through FiceCal's rule checker.
- `mirofish/`: seed pack and instructions for a MiroFish social simulation.
- `results/`: JSON outputs (fixed seeds, reproducible).
