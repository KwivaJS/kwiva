---
"@kwiva/schema": minor
"@kwiva/data": minor
"@kwiva/http": minor
"@kwiva/router": minor
"@kwiva/react": minor
"@kwiva/cli": minor
---

Deep-customize the three primary factories.

- **`@kwiva/data` (`defineModel`)** — Eloquent-grade query builder (full
  condition family incl. `orWhere`/`whereIn`/`whereBetween`/`whereRaw`/
  `whereColumn`/nested groups/`whereHas`, terminals incl. `exists`/`pluck`/
  `sole`/`cursor`/`simplePaginate`/`cursorPaginate`, aggregates), model statics
  (`firstOrCreate`/`updateOrCreate`/`findOr`/`destroy`/`forceDelete`/
  `onlyTrashed`/…), entity instance surface (`save`/`fill`/`isDirty`/`refresh`/
  `replicate`/`toJSON`), relation write handles
  (`associate`/`create`/`attach`/`sync`/`toggle`), `KwivaCollection`,
  `hidden`/`visible`/`appends` serialization, accessor/mutator attributes,
  global + local scopes, and the extended hook/observer set. Model IR additions
  are additive-only.
- **`@kwiva/http` (`defineController`)** — `head`/`options`/`all`/`method`/`ws`
  verbs, headers/cookies validation, `produces` negotiation (406), content-type
  body parsing (JSON/form/multipart + uploads), SSE/stream/NDJSON helpers,
  WebSocket routes + registry, OpenAPI 3.1 generation + mounted UI, declarative
  `cache`/`cors`/`rateLimit` rules, ETag conditional requests, and implicit model
  binding.
- **`@kwiva/router` + `@kwiva/react` (`definePage`)** — owned router core
  (matching/history/search/loaders/deferreds/redirect/notFound), file-routing
  scanner + route-tree codegen, and the React-free `definePage`/`loadPage`/
  `renderPage` SSR orchestration with typed search/loaderData inference and
  dehydrated state.
- **`@kwiva/cli`** — `kwiva make:page` generator.
