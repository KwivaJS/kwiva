# 14 — Testing, Reliability and Browser Compatibility

## 1. Current test architecture (verified)

- 20 test files colocated with the source under `packages/ui/src`.
- 122 tests, 337 expectations, green in 667 ms (`bun test src`).
- DOM tests use `happy-dom`.
- Repo-level functionality gates cover the SSR pipeline, matcher precedence,
  browser-safe imports, bundle splitting and the barrel surface.
- The todo example has a client test that mounts `hydrateApp` in a DOM.
- Type tests exist for `Link` (`link-types.test-d.ts`).

Assessment: tests are behavior-oriented at the unit level (they assert outputs
of public functions, not private helpers). The weak spot is integration: there
is no browser test driving clicks, back/forward, blockers, prefetch or 404
hydration.

## 2. Coverage matrix and gaps

### Routing

Covered: static/dynamic/splat/nested precedence, malformed encoding, optional
segments (unit). Missing: ambiguity between parametric siblings, Unicode
paths, case sensitivity, trailing slash, encoded separators, base paths,
layout association for dynamic routes, generated type accuracy beyond Link
params.

### Page execution

Covered: load, beforeLoad redirect, search 400 before load, notFound from load,
middleware short-circuit (unit). Missing: middleware redirect/notFound (which
currently 500s), execution order assertions, concurrent navigation races,
cancellation semantics, beforeLoad search visibility.

### Rendering

Covered: document response, head fields, error page, not found, streaming seed
ordering, suspense boundary. Missing: metadata merging across layouts,
duplicate meta, streaming post-shell error, HTML validity, status/headers
combinations, `Vary`, request abort.

### Hydration

Covered: islands define/hydrate in isolation, parseSeed. Missing: app-root
hydration with islands present (double-hydration), mismatched markup handling,
serialization failures, duplicate hydration, recovery, 404 direct load.

### Navigation

Covered: visit sequence, abort, redirects, cache/dedupe, pending boundary,
loaderDeps, snapshot restore, head updates, Link click semantics (unit).
Missing: real browser back/forward, blocker on popstate, hash preservation,
parallel rapid navigations in a DOM, prefetch policy.

### Build

Covered: route-tree emission determinism, routes emission, entry contents,
bundle splitting. Missing: asset manifest integrity across a real build,
stale manifest detection, server/client leakage scan of the built bundle.

### Reliability

Covered: some malformed URLs/manifests. Missing: aborted requests, disconnected
clients, stream errors, missing route files, partial hydration failures,
history quota exceeded.

## 3. Browser compatibility

- APIs used: `fetch`, `AbortController`, `URL`, `URLSearchParams`, `history`,
  `popstate`, `IntersectionObserver` (islands, guarded), `requestIdleCallback`
  (guarded), `requestAnimationFrame` (guarded), `document.startViewTransition`
  (guarded), `Element.scrollTo({behavior:"instant"})` (supported in modern
  engines; `instant` is in the CSSOM spec), `sessionStorage` (guarded by try).
- No Node-specific APIs in browser modules; `process` is not referenced.
- React 19 requires modern browsers (no IE).
- `history.state` snapshots require structured-clone-compatible data; devalue
  output can contain non-cloneable values? devalue stringify produces plain
  JSON-compatible structures for supported types (Map/Set/Date are cloneable;
  BigInt cloneable). Class instances are not supported by devalue anyway.
  Payload size remains the limit.
- No feature detection for `View Transitions` beyond the function check. Good.

Conclusion: modern-browser compatible; no polyfills needed beyond what React
requires. The compatibility risk is behavioral (history quota, snapshot
restore), not API availability.

## 4. Required validation strategy (summary; full plan in report 23)

1. Keep the unit suite as the fast gate.
2. Add a browser-level suite (Playwright or happy-dom where sufficient) for:
   Link navigation, back/forward, blockers, pending UI, 404 direct load,
   hydration mismatch, prefetch.
3. Add integration tests for the exact order: middleware → beforeLoad → search
   → layouts → load → head → render.
4. Add a generated-app smoke test that builds an example and asserts the
   manifest, entry and document.
5. Add performance regression tests for matcher scaling and layout resolution
   count (instrument call counts, not wall time).
6. Add security tests: `Vary`, seed redaction, tenant cache scoping, open
   redirect, protocol-relative URLs.

## 5. Findings

High: no browser-level navigation/hydration tests; 404 hydration untested.
Medium: no integration test asserting execution order; no security regression
tests; no performance gate.
Low: type tests limited to Link params.
