---
title: ADR-0023 — Laravel-shaped helpers without globals
status: Accepted
date: 2026-11-17
scope: @kwivajs/core, @kwivajs/http
---

# ADR-0023 — Laravel-shaped helpers without globals

## Context

Laravel apps reach for a large surface of global free functions: `str()`,
`blank()`, `data_get()`, `collect()`, `now()`, `abort()`, `redirect()` and many
more. Kwiva's default is different: app-facing constructs are `defineX`
factories (ADR-0009), dependencies are explicit, and engines stay sealed behind
their owning package. Copying Laravel's `globalThis` surface would break all
three properties.

The research base is Laravel 13.x: the Helpers/Strings/Collections docs plus
`Foundation/helpers.php` (13.x), `Support/helpers.php` (12.x) and
`Collections/helpers.php` (12.x). The documented surface is: ~57 misc helpers,
57 `Arr::*` methods, 94 `Str::*` statics, 128 fluent `Stringable` methods,
162 `Collection` methods, 24 higher-order messages and 5 `LazyCollection`-only
methods.

## Decision

### D1 — Explicit imports, no globals, no helper package

Helpers are plain exported functions in the package that owns the concern and
are imported explicitly, e.g.:

```ts
import { blank, config, dataGet, collect } from "@kwivajs/core";
import { redirect } from "@kwivajs/http";
```

- No `globalThis` writes; no `@kwivajs/helpers` package (would duplicate core).
- `@kwivajs/core/helpers` and `@kwivajs/core/collection` subpaths are available for
  tree-shaken imports; the main barrel re-exports them.
- Helpers are not `defineX` constructs; ADR-0009's covenant is untouched.

### D2 — Ambient state uses AsyncLocalStorage, never module globals

`config()` reads a new `config-als.ts` scope (`provideConfig`). `auth()` and
`request()` read the existing/new auth and request ALS scopes. `@kwivajs/http`
re-enters the request scope around both pipeline passes so `request()` and the
free `redirect()` work in hooks, resolvers and handlers.

### D3 — `dump()` / `dd()` route through the core logger

`dump(...values)` logs an info event via `createLogger()` and returns its
arguments. `dd(...values)` dumps, then throws `DumpError extends
KwivaError("INTERNAL")` carrying the values. Documented deviation from PHP's
`die`: the HTTP layer can render a response and tests can assert on the throw.

### D4 — Strings are out of scope; use an npm package

No `Str::*` or `Stringable` port. The docs' mapping table names `lodash-es`
(casing/truncate/deburr/escape) and the already-present `pluralize` dependency
for inflection. Rationale: the string surface is large, well-covered by npm,
and adds no Kwiva-specific behavior.

### D5 — Collection is curated and value-oriented, not a 162-method port

`collect()` returns `Collection<T>`, an array-backed class implementing only
the Laravel methods native JS cannot express directly:

- lookup/terminals: `first`, `last`, `after`, `before`, `firstWhere`,
  `firstOrFail`, `sole`, `hasSole`, `hasMany`, `all`, `toArray`, `toJson`
- predicate sugar: `where`, `whereBetween`, `whereIn`, `whereNotIn`,
  `whereNull`, `whereNotNull`, `whereInstanceOf`,
  `takeWhile`/`skipWhile`/`takeUntil`/`skipUntil`
- reshaping: `groupBy`, `keyBy`, `pluck`, `countBy`, `partition`, `chunk`,
  `split`, `splitIn`, `sliding`, `nth`, `dot`, `undot`, `collapse`, `flip`, `pad`
- aggregation: `sum`, `avg`, `min`, `max`, `median`, `mode`
- set ops: `diff`, `intersect`, `union`, `merge`, `only`, `except`, `unique`
- ordering: `sortBy`, `sortByDesc`
- flow: `tap`, `pipe`, `pipeThrough`, `when`, `unless`, `whenEmpty`,
  `whenNotEmpty`, `unlessEmpty`, `unlessNotEmpty`
- factories: `Collection.of/fromJson/times/range`, `collect()`

Native-JS equivalents (`map`, `filter`, `reduce`, `sort`, `slice`, `find`,
`includes`, `join`, `concat`, `reverse`, `values`, `keys`, `forEach`, and the
mutating `push`/`pop`/`shift`/`splice`/`put`/`forget`/`transform` family) are
**not** implemented. `LazyCollection`, macros and higher-order messages are
deferred. Object/Map input keeps its keys only for `dot()`/`flip()`; elsewhere
the collection is value-oriented.

Documented Laravel edge cases preserved: empty `first`/`last` → `null`,
`sum([])` → `0`, `avg([])` → `null`, `search` omitted (native `indexOf`),
loose equality for `where` family, last-wins `keyBy`, negative `pad` pads left.

### D6 — Naming

camelCase exports. Two deviations forced by JS:

- `data_get` → `dataGet`, `abort_if` → `abortIf`, etc.
- `with` → `withValue` (`with` is a reserved word in JS modules).
- `abort()` is typed `never` (it throws a `KwivaError` mapped from the HTTP
  status code).

### D7 — Explicit defer list

`view`, `route`, `asset`, `csrf_field`, `old`, `back()` sugar (except the HTTP
`back()` redirect twin), `cache`, `session`, `bcrypt`/`encrypt`/`decrypt`,
`Benchmark`, deferred functions, `Lottery`, `Pipeline`, `Sleep`, `Timebox`,
`URI` helpers, `fake`, `optional`, `once`, `literal`, `broadcast`, `event`,
`dispatch`, `validator`, `policy`, `resolve`, `response`, `report`, `context`,
`logger` object, translation helpers, `Arr::toCssClasses/Styles`.

**Amendment (ADR-0132):** event helpers are no longer deferred _as explicit
imports_ — `@kwivajs/events` exports `emit`, `emitIf`, `emitUnless`, `emitUntil`,
`listen`, `listenPattern`, `eventBus`, `defer` and `eventList`. D1 still holds:
there are no `globalThis` writes and no `event()`/`dispatch()` globals.
`dispatch` remains deferred to `@kwivajs/jobs`, and `broadcast` remains an HTTP
concern (`broadcastEvent` / `emitAndBroadcast`).

## Consequences

- Apps wanting Laravel string ergonomics add `lodash-es`/`pluralize`
  themselves; the framework does not pin those dependencies.
- The barrel-surface snapshot gains additive exports only; the graph stays
  acyclic (core depends on no `@kwivajs/*`; http depends on core as before).
- `abort` maps HTTP codes to the existing `ErrorCode` taxonomy:
  400→BAD_REQUEST, 401→UNAUTHORIZED, 403→FORBIDDEN, 404→NOT_FOUND,
  409→CONFLICT, 422→VALIDATION, 429→RATE_LIMITED, 500→INTERNAL (other codes:
  BAD_REQUEST).

**Related**: ADR-0009, ADR-0004, ADR-0013, ADR-0016.
