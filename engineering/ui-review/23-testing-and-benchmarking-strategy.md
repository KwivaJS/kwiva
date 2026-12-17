# 23 — Testing and Benchmarking Strategy

## 1. Principles

- Test public behavior, not private helpers.
- Every finding in report 19 gets a regression test when fixed.
- Fast unit tests gate every commit; browser tests gate releases.
- Benchmarks assert call counts and scaling ratios, not flaky wall-clock
  thresholds.

## 2. Test layers

| Layer                | Runner                                           | Scope                                                                   | Gate             |
| -------------------- | ------------------------------------------------ | ----------------------------------------------------------------------- | ---------------- |
| Unit                 | `bun test src`                                   | pure routing, pages, render helpers, navigation modules, islands        | every commit     |
| Functionality        | `bun test test/functionality`                    | cross-package invariants (SSR pipeline, matcher, imports, bundle split) | every commit     |
| Integration (server) | `bun test packages/ui/test`                      | controller + executor + document over a real `@kwiva/http` server       | every commit     |
| Browser E2E          | Playwright against `kwiva dev` on an example app | clicks, history, blockers, prefetch, hydration, 404                     | release          |
| Generated-app smoke  | build the todo example                           | entry + manifest + document assertions                                  | release          |
| Performance          | `bench/ui.ts`                                    | matcher scaling, layout resolution count, render passes                 | release (ratios) |
| Security             | unit + functionality                             | Vary, seed redaction, tenant scope, redirect policy, URL policy         | every commit     |

## 3. Required tests by area

### Routing

Static/dynamic/splat/nested precedence; parametric-sibling ambiguity rejected;
Unicode path; trailing slash; encoded `%2F`; malformed percent; case
sensitivity; optional segment backtracking; layout chain from the tree for
dynamic routes; generated `RegisteredPages` params for `:id?`.

### Page execution

Stage order (middleware → search → beforeLoad → layout loaders → load);
middleware redirect/notFound mapped; beforeLoad sees parsed search; invalid
search produces a 400 with fields; loader throwing a plain error produces 500;
redirect from layout loader mapped; concurrent navigation (second visit wins);
abort signal fires on disconnect.

### Rendering

Document prologue/epilogue snapshot; head merge with dedupe and title
template; error page; not found; streaming seed ordering; post-shell render
error keeps the document closable; status/headers pairs; `Vary: Accept`;
nonce on every script; JSON-LD escaping; protocol-relative URL rejected.

### Hydration

Root hydration with layouts; 404 direct load (no crash; bundled `/404`
renders); mismatched markup triggers `onRecoverableError`; island/app mixing
is a dev error; seed version mismatch fails clearly; session view excludes a
secret field.

### Navigation

Link plain-anchor semantics (modifier, middle, target, download, external);
hash preserved; missing params rejected in dev; back/forward restores without
fetch; back/forward blocked when a blocker is active; pending boundary after
`pendingMs`; redirect chain cap; failed navigation falls back to reload;
rapid navigation commits the last; stale envelope never commits.

### Cache and prefetch

Key canonicalization; deps replace search; identity change clears; tenant
scope isolates; LRU evicts; in-flight dedupe; prefetch disabled unless opted in;
prefetch dedupes and cancels.

### Build

Deterministic manifest; one page enumeration; layout module validation;
entry hydrates 404 only with a bundled page; asset manifest hashes and CSS per
route.

## 4. Browser compatibility matrix

- Chromium (latest), Firefox (latest), WebKit/Safari (latest) via Playwright.
- Assert: hydration, soft navigation, popstate restore, scroll restoration,
  view transitions feature-detected, `IntersectionObserver` fallback.

## 5. Benchmarking

Location: `bench/ui.ts` (root `bench/` already exists for the ORM).

Cases:

1. `matchRoute` over 100 / 1,000 / 5,000 routes (assert scaling ratio within
   1.5× of linear expectation until the trie lands, then sublinear).
2. `resolveLayouts` call count per request (instrument, assert 1).
3. React render pass count per document (instrument `renderToString` calls;
   assert ≤1 after the query fix).
4. Document assembly throughput (string vs stream).
5. Hydration mount time in happy-dom for a 100-route app.

Reporting: median of 20 runs, machine note, committed JSON baseline that may
only improve (same ratchet style as the size budget).

## 6. Reproducibility rules

- Same Bun version and lockfile.
- Warm-up before measurement.
- Compare ratios across machines, never absolute times.
- Every performance claim in docs must link to a committed baseline.

## 7. Release gates

- All P0/P1 findings closed or explicitly deferred with an ADR.
- Browser E2E green on three engines.
- No regression in benchmark ratios.
- `bun run ci` green.
- Docs updated for every public change.
