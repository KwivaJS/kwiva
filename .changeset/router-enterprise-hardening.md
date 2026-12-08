---
"@kwiva/ui": minor
"@kwiva/core": minor
"@kwiva/cli": minor
---

Harden the owned router to enterprise grade without adding an engine.
Optional route segments (`/posts/:id?`) match zero or one segment anywhere in
a path and rank between dynamic and splat routes; codegen marks their params
optional in `RegisteredPages`; `compileHref` drops absent optional segments.
Route trees now auto-parent each node to its nearest covering layout (an
explicit `parentId` still wins) and the layout chain for a match follows tree
ancestors instead of a prefix scan. Route cache keys are canonical (sorted
search) and can be partitioned by a page's new `loaderDeps` fingerprint, with
`gcTime` retention honored (default `DEFAULT_GC_TIME`) and dependency-aware
`invalidateRoute`/`prefetchRoute`/`refreshRoute`. Slow soft visits publish the
page's `pendingComponent` after `pendingMs` (default 1000ms). `useSearch`
parses synchronous Standard Schema validators during render through the new
`tryParseWithSchemaSync` core helper, removing the raw-search first paint.
Layouts may export `load(ctx)`; the matched chain runs in parallel after
middleware/search validation, results reach the page through
`ctx.layoutData` and each layout through the `data` prop, and they travel in
envelope v2 and the hydration seed (also restored from history snapshots).
