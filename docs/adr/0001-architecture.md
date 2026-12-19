# ADR 0001: v2 architecture

- **Status:** Accepted (plan approved by DK, 19 Dec 2026)
- **Context:** v1 is a single 631 KB HTML file. Its logic is duplicated in a partial `src/` extraction, it has no tests, and its results are not reproducible. v2 must be a defensible research artefact.

## Decision

1. **Monorepo** with npm workspaces: `packages/engine`, `packages/focus` (Phase 1), `packages/data`, `apps/web` (Phase 1) and `apps/mcp` (Phase 2).
2. **The engine is pure TypeScript** and is tested with Vitest. The UI, MCP server and simulation bridge all call the same engine, so there is no parity drift between them.
3. **Static hosting** on GitHub Pages. There is no backend.
4. **FOCUS files are processed in the browser** with DuckDB-WASM (Phase 1). Billing data never leaves the user's machine, which supports research ethics and pilot adoption.
5. **UI** uses Vite + React + TypeScript. Charts use Observable Plot or D3.
6. **Every default value is in `packages/data`** with an evidence label and source.

## Consequences

- There is more structure than v1. This is worth it, because the formulas become testable and citable.
- Adding a new calculation needs a spec section, an engine function and a test. A pull request without all three is incomplete.

## Alternatives rejected

- **Refactoring v1 in place.** The structural model flaws (M1 to M3) and the logic duplication would carry over.
- **A hosted backend with a database.** This adds cost, operations work and data-protection burden, and the research questions do not need it.
