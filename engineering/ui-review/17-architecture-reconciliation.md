# 17 — Architecture Reconciliation

## 1. Current architecture vs greenfield

| Dimension            | Current                                  | Greenfield                     | Gap                    |
| -------------------- | ---------------------------------------- | ------------------------------ | ---------------------- |
| Router ownership     | Kwiva-owned matcher + browser runtime    | same                           | none (confirmed)       |
| React seal           | enforced by exports and gates            | same                           | none                   |
| Route representation | shared `RouteTree` at runtime            | same                           | none                   |
| Route enumeration    | 3 producers + runtime derivation         | 1 manifest                     | **structural**         |
| Layout association   | raw URL prefix                           | route tree                     | **structural**         |
| Execution pipeline   | two stages with different error handling | one executor                   | **structural**         |
| Search timing        | after `beforeLoad`                       | before `beforeLoad`            | **fixable**            |
| Envelope/seed        | v2 + legacy aliases, missing search      | one contract with search/error | **contract change**    |
| Hydration            | root + islands coexist                   | one root, islands exclusive    | **structural**         |
| Streaming            | implemented, weak error/cancel           | correctness-first              | **narrow fixes**       |
| Cache/prefetch       | unbounded, tenant-blind, partly dead     | scoped, bounded, opt-in        | **rewrite one module** |
| Document/head        | hard-coded shell + merge rules           | Document contract + collector  | **additive**           |
| Types                | params typed, search/load not            | full register                  | **additive**           |
| Build                | Bun.build + route maps                   | same                           | none                   |
| HTTP integration     | fallback controller + double match       | one owned match                | **narrow**             |

## 2. Strategy evaluation

### A — Incremental improvement

Preserve everything; fix bugs one by one.

- Effort: low. Risk: low. Compatibility: perfect.
- But it leaves the structural defects: the dual hydration model, the triple manifest, layout-by-URL and the split error contract. Each is a source of recurring bugs that local fixes will not remove.
- Verdict: **insufficient**.

### B — Selective subsystem reconstruction

Keep the package and public concepts; rebuild the route manifest, route executor, layout association, hydration ownership, cache and streaming error contract.

- Effort: medium-high (the tangled modules are small: ~5.8k LOC total).
- Risk: medium; mitigated by the existing 122-test suite and the functionality gates.
- Compatibility: high; `definePage`, `Link`, hooks, matcher and seed survive.
- Maintenance: much lower; one manifest, one pipeline, one root.
- DX: higher; `beforeLoad` sees search, back/forward blocked, 404 hydrates.
- Testing: the current suite plus new integration tests.
- Release risk: moderate but staged by phase.
- Verdict: **selected**.

### C — Shared architectural foundation

Introduce common abstractions where subsystems duplicate.

- This is not an alternative to B but an element of it: the single manifest and the single route executor are the shared foundations. Adopted inside B.

### D — Major architectural redesign

Replace most internals while keeping public concepts.

- Overlaps B but implies rewriting the matcher, the renderer and the browser runtime. Evidence does not justify that: matching is correct (only linear), the renderer is a thin, correct Fizz adapter, and the visit core is sound.
- Verdict: **rejected as overreach**.

### E — Complete rewrite

Rebuild from first principles.

- Would discard a correct, tested matcher, a good page contract and a working streaming adapter. The problems are concentrated in a handful of modules, not in the foundations.
- Verdict: **rejected**.

## 3. Decision

**Strategy B, with the shared-manifest/shared-executor element of C.**

Scope of the reconstruction:

1. `routing/` + `pages/tree.ts` + CLI codegen → one manifest; add ambiguity detection and a compiled matcher index (keep the current algorithm as oracle).
2. `render/route.ts` → one executor with a `RouteResult` union and a single error contract; search before `beforeLoad`.
3. `pages/layout-resolution.ts` → tree-associated layout chain, resolved once per request.
4. `render/document.ts` + `head-merge.ts` → Document contract + head collector with dedupe.
5. `render/stream.ts` → abort signal, backpressure, post-shell error contract.
6. `navigation/` → explicit router state machine, blockers on popstate, bounded snapshots, scoped LRU cache, wired prefetch policy.
7. `islands/` → exclusive mode guard; root hydration remains canonical.
8. `cli` entry generation → hydrate only when a route matches (or a bundled `/404` exists).
9. Headers → `Vary: Accept` always; session view redaction.

Explicitly preserved: the public `definePage`/`Link`/hooks API, `matchRoute`
semantics, `buildTree` output shape (additive fields only), seed serialization
(devalue + escaping), the React seal, the Bun-native build.

## 4. Why not a rewrite, in evidence

- `routing/match.ts` is 241 lines, tested for precedence and malformed input, and is the single matcher shared by server and client.
- `render/stream.ts` is a 144-line adapter over the supported Fizz Bun build.
- `navigation/visit.ts` already implements abort, sequence guarding, dedupe and redirect caps.
- The 122-test suite is green in 667 ms; a rewrite would invalidate it.

The failures are in composition (manifests, hydration ownership, layout association, error transport), which is exactly what selective reconstruction addresses.
