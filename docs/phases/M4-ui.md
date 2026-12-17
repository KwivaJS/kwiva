# M4 — UI

**Goal:** `@kwivajs/ui` and `@kwivajs/client` packages: `definePage`, layout
resolution (`src/ui/layouts/`), server rendering, client singleton, data hooks, WebSocket hooks — plus the upgrade batches: the Eden-backed typed proxy, Inertia-style `useForm`, typed soft navigation (`Link`/`useRouter`/`usePage`, ADR-0017), and the Bun-native dev/build/test toolchain with route-tree codegen (ADR-0014).

**Depends on:** M3 (http), M5 (auth).
**Enables:** M8 (example app uses pages).

> Implementation order differs from batch numbering: 4.2 (page factory) →
> 4.3/4.4 (client) → 4.6 (renderer) → 4.5 (navigation) → 4.1 (toolchain,
> which serves the renderer). Batches keep their planned numbers below.

---

## Skills to load

| Skill                            | When                                                   |
| -------------------------------- | ------------------------------------------------------ |
| `clean-architecture`             | All batches — renderer engine seal                     |
| `frontend-ui-engineering`        | Batch 4.2 — component patterns                         |
| `react-modernization`            | Batches 4.2, 4.4, 4.5, 4.6 — React 18+ features, hooks |
| `react-state-management`         | Batch 4.4 — cache/state for data hooks                 |
| `typescript-advanced-types`      | Batches 4.3, 4.1 — proxy + codegen types               |
| `api-and-interface-design`       | Batch 4.3 — client API surface                         |
| `verification-before-completion` | M4 gate — final verification                           |

---

## Batch 4.1 — Toolchain integration

**Skills:** `clean-architecture`

**Description:** Bun-native dev/build/test toolchain inside `@kwivajs/cli`
(no Vite — ADR-0005 withdrawn): `kwiva dev` supervises a child server
(`.kwiva/serve.gen.ts` → `bootDevServer`), `kwiva build` emits the
production bundle, `kwiva test` passes through to `bun test`. Route-tree
codegen (ADR-0014): `dev`/`build` emit the derived page registry + RPC
route map + introspected input/output types into
`src/.kwiva/types/route-tree.gen.ts` (valibot default, zod best-effort,
`unknown` fallback); regenerated on page/route add/rename/remove. The
browser entry (`.kwiva/entry.client.tsx`) wires client config + route map
into `initClient` and pages + layouts into `hydrateApp`; Bun.build bundles
it (automatic JSX, workspace-symlink resolver plugin). Dev loop is
full-page reload over SSE (`/__kwiva/reload`, generation counter) —
Laravel-parity; Fast Refresh is future work.

### Checklist

- [x] `kwiva dev` — child supervision (respawn on server files, rebuild on
      UI files), SSE reload, generation counter
- [x] `kwiva build` — route tree + minified bundle to `dist/`
- [x] `kwiva test` — `bun test` passthrough
- [x] Route-tree codegen (`collectRoutes`/`collectPages`/`emitRouteTree`)
- [x] Schema introspection (valibot + zod, purity tracking)
- [x] Generated browser entry + Bun.build pipeline
- [x] `bootDevServer` (assemble, policies, pages, layouts, dev assets,
      database-when-configured)
- [x] Core discovery recurses into nested page folders (ADR-0014)

### Documentation

- `docs/framework/06-package-map.md` — @kwivajs/cli surface
- `docs/framework/12-ui.md#dev-experience-with-hmr` — reload semantics
- `docs/framework/adr/ADR-0016-client-transport.md` — transport note

### Commit

```
feat(cli): implement dev/build/test toolchain with route-tree codegen
```

---

## Batch 4.2 — definePage + layout resolution

**Skills:** `frontend-ui-engineering`, `react-modernization`

**Description:** `definePage` two forms (ADR-0014; explicit path wins),
`load`/`render`/`head`/`middleware`, `redirect()`/`notFound()` control
flow, and layout resolution over `src/ui/layouts/` — plain components
(default export, else first function export; no `defineLayout`, ADR-0013).
Concrete-pathname matching (deepest last, ancestors compose outward);
`root.tsx` is the `[]` mirror. `matchPath` extracts params (splats
included). Convention-based naming: const name IS the identity — no string
name argument.

### Checklist

- [x] `packages/ui/src/define-page.ts` — factory, head, control flow
- [x] `packages/ui/src/layout-resolution.ts` — mirrors, `LayoutProps`,
      `matchPath`
- [x] Export `definePage`, `LayoutProps` from `@kwivajs/ui`

### Documentation

- `docs/framework/12-ui.md#pages-and-server-rendering` — definePage
- `docs/framework/12-ui.md#file-based-routing` — file-derived routes (ADR-0014)
- `docs/framework/12-ui.md#layouts` — layout resolution

### Commit

```
feat(ui): implement definePage and layout resolution
```

---

## Batch 4.3 — `@kwivajs/client`: client singleton + typed proxy

**Skills:** `clean-architecture`, `typescript-advanced-types`, `api-and-interface-design`

**Description:** The config-built `client` singleton (`ClientConfig`:
`baseUrl`, `headers`, `credentials`, `fetch`, `onError`, `websocket`).
Transport is Eden Treaty at runtime (ADR-0012, ADR-0016), sealed here: the
proxy walks treaty paths from generated route templates
(`client.PostsController.get({ params })`), so app code never touches Eden.
Static types come from the route tree (`ClientRegister` augmentation), not
Eden's Elysia-1.x inference. Per-call `{ headers, query, fetch }`
overrides; errors normalize to the framework shape and throw (after
`onError`); in-process `instance` transport for SSR/tests.

### Checklist

- [x] `@elysia/eden` + `@tanstack/react-query` installed in `packages/client`
- [x] `packages/client/src/client-config.ts` — `ClientConfig` + validation
- [x] `packages/client/src/route-tree.ts` — `RouteRecord`,
      `ClientRegister`, `TypedClient`, `CallOptions`
- [x] `packages/client/src/client.ts` — `initClient`, `client` proxy,
      error normalization, bracket-walked Eden transport
- [x] Verify engine-seal test passes (`@elysia/eden` only in `@kwivajs/client`)

### Documentation

- `docs/framework/09-client.md#the-client` — singleton + config
- `docs/framework/09-client.md#configuration` — config table
- `docs/framework/adr/ADR-0016-client-transport.md` — Eden runtime note

### Commit

```
feat(client): implement config-built client singleton with typed proxy
```

---

## Batch 4.4 — `@kwivajs/client`: data hooks + WebSocket hooks

**Skills:** `react-modernization`, `react-state-management`

**Description:** `useList`/`useResource` (shared keys `["kwiva",
controller, method, args]`, SWR), `useMutation` (family invalidation by
default, per-call override, single invalidation point), `useInfiniteList`
(page-param merging, structural flattening), `invalidate` (family or
route), `ClientProvider` + `getQueryClient`/`dehydrateClient` (browser
singleton, per-render server clients). `useWsSubscription`
(`{ data, error, status, send }`, reconnect with backoff, abort teardown)
and `useConnectionState` (aggregate) over native WebSocket — the M3
protocol is lockstep (each server yield awaits one client message) and the
server now closes on generator return. Inertia-style `useForm` (errors
mapped from `fields`, `progress: null` — fetch has no upload progress).

### Checklist

- [x] `packages/client/src/hooks/` — reads, mutation, infinite, invalidate,
      query client, connection manager, WS hooks, `useForm`
- [x] Segmented query keys (family prefix-matching that TanStack honors)
- [x] SSR hydration support (`ClientProvider`, dehydration helpers)
- [x] WS reconnect/backoff/status + aggregate connection state
- [x] Verify engine-seal test passes (`@tanstack/*` only in `@kwivajs/client`)

### Documentation

- `docs/framework/09-client.md#data-hooks` — hook set
- `docs/framework/09-client.md#refetch-and-staleness` — cache semantics
- `docs/framework/09-client.md#usewssubscription` — subscription hook
- `docs/framework/09-client.md#useconnectionstate` — connection state
- `docs/framework/09-client.md#useform` — form helper

### Commit

```
feat(client): implement data hooks, WebSocket hooks, and useForm
```

---

## Batch 4.5 — Typed navigation (ADR-0017)

**Skills:** `react-modernization`

**Description:** Soft navigation over the JSON envelope (`Accept:
application/json` → `{ component, url, props }`): `visit` fetches,
resolves the component by pattern, pushes history, re-renders — unknown
patterns degrade to full reload. `Link` (same-origin left-clicks visit),
`useRouter` (`visit`/`reload`/`back`/`on`), `usePage`
(`{ url, component, props, session }`), `preserveState` merging,
`start`/`finish`/`error` progress events, `popstate` support.
`hydrateApp` reads the seed and owns the tree. Prefetching and partial
reloads deferred (ADR-0017).

### Checklist

- [x] `packages/ui/src/navigation.ts` — provider, hooks, router, `Link`,
      `hydrateApp`, envelope fetching
- [x] `docs/framework/adr/ADR-0017-typed-navigation.md`
- [x] Seed carries `session` (layouts + `usePage` without round-trips)

### Documentation

- `docs/framework/12-ui.md#navigation` — Link/useRouter/usePage
- `docs/framework/07-feature-catalog.md` — navigation entries

### Commit

```
feat(ui): implement typed navigation with Link, useRouter, and usePage
```

---

## Batch 4.6 — Server rendering + hydration + exports

**Skills:** `clean-architecture`

**Description:** `renderPage`: `load` server-side → layouts compose
(deepest first) → `renderToString` → document shell (`<head>` from
`PageHead`, XSS-escaped) + hydration seed (`{ props, session }`) + client
script. `createPagesController` compiles discovered pages into an
`@kwivajs/http` controller (node-only `@kwivajs/ui/server` subpath — the main
barrel stays browser-parseable), so middleware/auth/`onError` behave like
RPC routes. Additive pages keep explicit paths; duplicates throw
(ADR-0014). `@kwivajs/http` closes WS sockets on generator return (leak fix).

### Checklist

- [x] `packages/ui/src/renderer.ts` — SSR pipeline, shell, seed, envelopes
- [x] `packages/ui/src/server.ts` — pages controller + layout discovery
- [x] `@kwivajs/ui/server` subpath export (node-only code isolated)
- [x] HTML shell: `<!DOCTYPE html>`, `<head>`, `<body>` structure
- [x] Export `definePage`, `LayoutProps`, `Link`, `useRouter`, `usePage`
- [x] Verify engine-seal test passes (renderer sealed behind `@kwivajs/ui`)
- [x] Verify graph gate passes

### Documentation

- `docs/framework/12-ui.md#server-rendering` — SSR pipeline
- `docs/framework/12-ui.md#hydration` — hydration pattern
- `docs/framework/12-ui.md#rendering-engine-boundary` — engine seal

### Commit

```
feat(ui): implement SSR, hydration, and finalize all exports
```

---

## M4 gate

```bash
cd packages/ui
bun run typecheck
bun test
cd ../..
cd packages/client
bun run typecheck
bun test
cd ../..
cd packages/cli
bun run typecheck
bun test
cd ../..
bun test test/functionality/
```

Create changesets: `@kwivajs/ui` — minor bump — "Pages, layout resolution, typed navigation, and SSR."; `@kwivajs/client` — minor bump — "Typed client, data hooks, WebSocket hooks, useForm."; `@kwivajs/cli` — minor bump — "dev/build/test toolchain with route-tree codegen."; `@kwivajs/http` — patch — "Close WS sockets on generator return."; `@kwivajs/core` — patch — "Recursive page discovery."

### What DONE looks like

- `@kwivajs/cli` wires the dev server, build pipeline, and test runner
- `packages/ui/src/define-page.ts` exports `definePage`
- `packages/ui/src/layout-resolution.ts` resolves `src/ui/layouts/` by path
- `packages/ui/src/navigation.ts` exports `Link`, `useRouter`, `usePage`,
  `hydrateApp`
- `packages/ui/src/renderer.ts` exports the SSR pipeline
- `packages/ui/src/server.ts` exports the pages controller (subpath)
- `packages/client/src/client.ts` exports the config-built `client` singleton
- `packages/client/src/hooks/` exports all data hooks + WS hooks + `useForm`
- Renderer engine sealed behind `@kwivajs/ui`
- Eden and TanStack Query sealed behind `@kwivajs/client`
- All type-check and pass tests
- Engine-seal and graph gates pass
- Changesets created
