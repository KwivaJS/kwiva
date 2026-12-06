---
"@kwiva/core": minor
"@kwiva/data": minor
"@kwiva/http": minor
"@kwiva/testing": minor
"@kwiva/cli": patch
"@kwiva/ui": patch
---

v1 Phase 1 — release integrity, app-owned database, graceful shutdown (ADR-0136/0137).

- `@kwiva/core`: `AppContext.database?: DatabaseSeam` (structural, no new
  `@kwiva/*` dependency). `DatabaseSeam` is additive.
- `@kwiva/data`: `getKysely()` resolves the app-owned handle from the current
  app-context scope first; `configureDatabase()` becomes a deprecated shim.
- `@kwiva/http`: `OpenAPIOptions.enabled` plus `openAPI: false` on `bootApp`;
  `AppServer.shutdown()` drains `waitUntil` work then stops Elysia.
- `@kwiva/testing`: `bootAppFromRoot` installs the configured database handle
  and exposes `BootedRoot.shutdown()`; `src/config/openapi.ts` section;
  additive `WithAppContext.http` verb helpers.
- `@kwiva/cli`: published `files` now include `src` alongside `bin/kwiva`
  (full packed-install proof and the rest of the package graph are in
  `v1-packaging.md`).
- `@kwiva/ui`: removed an unused `RouteTree` import.
- Repo gates: `bun run ci` now runs lint and example typecheck/test; ratchet
  baselines no longer self-heal (`KWIVA_UPDATE_BASELINES=1` to create);
  browser-reachable core-root imports are gated.
- Elysia stays at `2.0.0-beta.30` with a signed risk acceptance (ADR-0136):
  no stable Elysia 2 exists and `2.0.0-rc.6` broke WebSocket tests.
