# Refactoring decisions

Decision log for the framework-wide architecture review. Existing ADR numbers
are never renumbered; new decisions draw from the reserved blocks in
`docs/framework/adr/ADR-0025-adr-numbering-registry.md`.

## D1 — One kernel, one boot seam (accepted)

`createKernel()` in `@kwivajs/core` is the additive composition entry point;
`bootAppFromRoot` composes through it and CLI dev / `withApp` are thin
consumers. Core stays dependency-free by injecting package-specific config
section initializers rather than importing owner packages.

_Alternatives:_ keep three hand-written roots (rejected — caused divergent
config application and un-instantiated services); move boot into `@kwivajs/http`
(rejected — ui cycle).

## D2 — One HTTP pipeline (accepted)

Auto-REST specs are wrapped as synthetic Kwiva routes so they traverse the same
pipeline as controllers. `permission` is enforced through an `AppContext`
checker installed by `@kwivajs/auth`, keeping http→auth acyclic.

## D3 — Canonical error contract in core (accepted)

`ERROR_STATUS`, `statusForCode`, `codeForStatus` and `normalizeError` live in
`@kwivajs/core`; http maps thrown→wire, client maps wire→`KwivaError`. The old
per-package status tables were deleted, not duplicated.

## D4 — Runtime objects with ownership (accepted)

`AuthRuntime`, `JobRuntime`, `createStorage`, `createEventBus`, `createKernel`
own process state and expose `install()`/`dispose()`. Module globals remain as
delegating shims for backward compatibility. Multi-app hosts and tests can now
isolate state.

## D5 — `defineCommand` moved to core (accepted)

The app-facing factory belongs in the kernel; `@kwivajs/cli` re-exports it so no
consumer breaks. Generated command templates no longer import the binary
package from app code.

## D6 — Internal dependencies use `workspace:*` (accepted)

All `@kwivajs/*` dependencies inside the monorepo use the workspace protocol;
changesets rewrite them on publish. This removes stale pinned versions and the
lockfile example-version skew.

## D7 — Parked `.moon/` removed (accepted)

`.moon/` targeted a pre-1.0 moon schema and could not be parsed by the
installed moon ≥1.0. `scripts/workspace.ts` + `scripts/ci-validate.ts` are the
single toolchain; the `@moonrepo/cli` devDependency was removed. CI stage names
that still say `(moon :…)` are cosmetic labels from `ci-validate.ts`.

## D8 — Search implementation moved into `@kwivajs/data` (accepted)

`@kwivajs/search` keeps its public names as a re-export shim. Federated search is
query orchestration over the same SQL compiler, not a separate engine; the
dead `engine: "postgres"` discriminant remains only for config compatibility.

## D9 — Collection split deferred (deferred, major version)

`@kwivajs/core/collection` cannot be extracted into `@kwivajs/collection` while
core must have zero `@kwivajs/*` dependencies and the public barrel is
additive-only. Extraction would require core to stop re-exporting `Collection`
(a breaking change). Revisit at the next major.

## D10 — Storage asset helpers split (deferred, package-boundary change)

`packages/storage/src/assets/` is unrelated to disks. Moving it to a standalone
package is possible additively, but both storage and ui already export their own
`assetUrl`/manifest helpers; a single home requires a coordinated barrel change
in two packages. Defer until the next major to avoid a half-migrated surface.

## D11 — Durable queue contract (accepted)

Additive `DurableQueueEngine` alongside `QueueEngine`, implemented by
`@kwivajs/jobs-pg-boss`. In-process retry stays the default; durable engines own
lease, retry and failure outcomes so I/O errors surface instead of being
swallowed by fire-and-forget persistence.

## D12 — UI page contracts unified (accepted)

One `PageSnapshot` wire contract, one `composeTree`, one head-normalization
helper shared by server markup and client DOM application. All public exports
stay byte-compatible; the v2 route/envelope runtime remains untouched.
