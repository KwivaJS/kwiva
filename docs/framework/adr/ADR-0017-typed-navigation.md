---
title: ADR-0017 — Typed soft navigation
status: Accepted
date: 2026-10-15
scope: @kwivajs/ui, @kwivajs/cli
---

# ADR-0017 — Typed soft navigation

> **Numbering note:** originally drafted as ADR-0015, renumbered to
> ADR-0017 because ADR-0015 already names the `defineContract` factory
> (accepted 2026-10-14, one day earlier).

## Context

ADR-0014 derived page routes from files and noted the generated route tree
as "the foundation a future navigation API would type against" — while
explicitly deferring any typed `Link`/`useNavigate` API. M4 now builds that
future: pages need Inertia-style soft navigation (no full reload) that

- keeps the SSR contract intact — the same `load` produces the same props
  whether the request wants a document or a JSON envelope;
- types `href`s and props against the derived route tree, not loose strings;
- reads the same `session`/`can` payload the server rendered, so client
  components and layouts do not refetch identity.

Two constraints shape the design. First, navigation must add no engine — the
transport already exists (`fetch` + Eden, ADR-0012/ADR-0016) and the renderer
already owns the page registry (ADR-0014). Second, layouts stay app code
(ADR-0013), so client-side layout resolution must reuse the exact rule the
server applied rather than re-declaring it.

## Decision

### D1 — One envelope, two representations

The same page resolution serves both SSR and soft visits. A request that
accepts `application/json` receives `{ component, url, props }` in place of a
document; `load` runs identically and layouts are not serialized (the client
resolves them). `usePage()` exposes the client state as
`{ url, component, props, session }`.

### D2 — Router: `visit` / `reload` / `back` plus progress events

`useRouter()` returns
`{ visit(url, { replace, preserveState }), reload(), back(), on('start' | 'finish' | 'error', listener) }`.
`visit` fetches the envelope, resolves the component by pattern from the
bundled manifest, pushes or replaces history, and re-renders; back/forward
re-fetch the envelope. `preserveState` shallow-merges named props (or all of
them) across a visit, so a form is not reset by navigation. When no bundled
pattern matches, navigation degrades to a full page reload — never a blank
shell.

### D3 — `Link` is a typed anchor, not a wrapper component

`Link` renders a real `<a>`: same-origin unmodified left-clicks soft-visit,
while modifier keys, middle-click, `target`, external URLs, and downloads
behave like a plain anchor (the platform keeps working). `href` types against
the generated route tree once codegen has run and falls back to `string`
otherwise.

### D4 — Hydration owns the tree

`hydrateApp` reads the embedded seed (`window.__KWIVA__`), hydrates `#root`
with `hydrateRoot`, provides the navigation context, intercepts history, and
resumes the dehydrated query cache (ADR-0012 hooks) and `useSession` without a
repeat fetch. The seed carries the initial `url`, `component`, `props`, and
`session` — the same envelope D1 defines.

### D5 — Ownership and codegen

- **Runtime** is owned by `@kwivajs/ui`: `Link`, `useRouter`, `usePage`,
  `hydrateApp`, `renderPageState`. Bun-native server-only serving (`createPagesController`,
  layout discovery) lives behind the `@kwivajs/ui/server` subpath so the main
  barrel stays browser-parseable.
- **Types** come from ADR-0014's codegen (`src/.kwiva/types/route-tree.gen.ts`,
  emitted by `@kwivajs/cli`), which augments the page registry and the client
  route types. App code imports types from `@kwivajs/*` only — no generated
  runtime imports.
- **Transport** stays in `@kwivajs/client` and native `fetch` (ADR-0016).
  Navigation introduces no engine and no new package edge beyond the existing
  `ui → client → http` chain (ADR-0009).

## Consequences

- Pages are typed end-to-end: route → params → `load` props → `Link` `href`.
- Soft navigation reuses the SSR `load`, so the server and client data paths
  cannot drift.
- Layout resolution is shared code (server `resolveLayouts`, client manifest),
  so a layout file scopes the same subtree on both sides.
- **Deferred** (documented in `12-ui.md`, post-M4 follow-ups): link
  prefetch-on-hover, partial reloads, and deferred props. React Fast Refresh
  (state-preserving HMR) remains behind the dev-server seam.

**Related**: ADR-0014 (deferral realized here), ADR-0012 and ADR-0016
(transport), ADR-0013 (layouts stay app code), `docs/framework/12-ui.md`,
`docs/phases/M4-ui.md`.

## Amendment (R2 refinement)

D5 still holds: head updates on soft visits are implemented inside `@kwivajs/ui`
with DOM APIs and a resolved `head` carried in the envelope/seed — no
head-management package was adopted and no new engine seal was introduced. The
seed now also carries `url` and `component`, fulfilling D4 literally, and
preserved state no longer overwrites fresh server props. `Link` honors the full
plain-anchor contract from D3. `@unhead/react` remains a documented alternative
if provider-level head management is needed later; adopting it would require a
further amendment.

## Amendment (V1–V5 router refactor)

D1's envelope is now version 2: `{ version, status, url, routeId, pattern,
params, search, head, matches }` with legacy `component`/`props`/`head`/`url`
fields emitted alongside it for one major. D2's `visit` adds `AbortController`,
a monotonic `visitId`, in-flight dedupe, URL-keyed stale cache, and namespaced
`history.state.__kwiva` snapshots; back/forward restores without a fetch.
D3's `Link` hard-switches `href` → typed `to` plus `params`/`search`, augmented
through `RegisteredPages`. D4's seed carries `version: 2`, per-route `matches`,
and the seed skeleton is emitted in the document prologue so streaming hydration
can start early. Route-level `errorComponent`, `pendingComponent`,
`notFoundComponent`, `validateSearch`, `beforeLoad`, blockers, focus/announce,
scroll restoration, prefetch, optional view transitions, and an event timeline
are now owned by `@kwivajs/ui`. No router engine was adopted; the transport and
package direction from D5 are unchanged.

## Amendment (router enterprise hardening)

The router was hardened instead of being replaced (TanStack Router, React
Router v7, wouter and a Svelte renderer were evaluated; see the router
integration plan). Decisions:

- **No engine.** D5's "no router engine" stands: the owned matcher and
  navigator remain, with no new package edge. TanStack Router stays a
  reference; React Router v7 was rejected for its Vite/framework-mode server
  model, and wouter for lacking loaders, SSR data and search validation.
- **Svelte is a renderer question, not a router question.** A future
  `@kwivajs/ui-svelte` could implement the same envelope/seed protocol; no
  migration is planned.
- **Optional segments** (`/posts/:id?`) extend the matcher's segment kinds
  (rank: static > dynamic > optional > splat). `matchPath` now delegates to
  the one matcher instead of keeping a second implementation.
- **Tree-driven layout chain.** The layout chain for a match follows the
  winning page's `parentId` ancestors; prefix matching remains only for
  parentless trees.
- **Cache keys are canonical and dependency-aware.** `loaderDeps` replaces the
  search portion of the key; `gcTime` retention is honored.
- **Layout loaders.** Layouts may export `load(ctx)`; the chain runs in
  parallel after middleware/search validation and its results travel through
  `ctx.layoutData`, the layout `data` prop, envelope v2 and the hydration seed.
- **Sync search validation** uses `tryParseWithSchemaSync` from
  `@kwivajs/core` during render; async schemas are unchanged.
