# M4 — UI

**Goal:** `@kwiva/ui` and `@kwiva/client` packages: `definePage`, layout
resolution (`src/ui/layouts/`), server rendering, client singleton, data hooks, WebSocket hooks.

**Depends on:** M3 (http), M5 (auth).
**Enables:** M8 (example app uses pages).

---

## Skills to load

| Skill | When |
| --- | --- |
| `clean-architecture` | All batches — renderer engine seal |
| `frontend-ui-engineering` | Batch 4.2 — component patterns |
| `react-modernization` | Batches 4.2, 4.3, 4.4 — React 18+ features, hooks |
| `react-state-management` | Batch 4.3 — cache/state for data hooks |
| `typescript-advanced-types` | Batch 4.3 — typed proxy generation |
| `api-and-interface-design` | Batch 4.3 — client API surface |
| `nextjs-app-router-patterns` | Batch 4.5 — SSR patterns (reference) |
| `verification-before-completion` | M4 gate — final verification |

---

## Batch 4.1 — Toolchain integration

**Skills:** `clean-architecture`

**Description:** Implement the dev/build/test toolchain inside `@kwiva/cli`:
dev server with HMR middleware inside the Elysia server (ADR-0011),
production build, and test runner on the Bun runtime.

### Checklist

- [ ] Dev server: CLI-owned dev middleware inside the Elysia server (ADR-0011)
- [ ] Build: production build pipeline
- [ ] Test: `bun test` runner wiring
- [ ] Route-tree codegen (ADR-0014): `dev`/`build` emit the derived page
      registry + types into `src/.kwiva/types/route-tree.gen.ts`; regenerate on
      page add/rename/remove
- [ ] HMR configuration: page/layout/client hot reload
- [ ] Server-file changes trigger CLI restart

### Documentation

- `docs/framework/06-package-map.md` — @kwiva/cli surface

### Commit

```
feat(cli): implement dev/build/test toolchain integration
```

---

## Batch 4.2 — definePage + layout resolution

**Skills:** `frontend-ui-engineering`, `react-modernization`

**Description:** Implement `definePage` for server-rendered
UI units with load/render pattern, plus layout resolution over
`src/ui/layouts/` — plain components, no `defineLayout` factory (ADR-0013).
Convention-based naming: const name IS the
identity — no string name argument.

### Checklist

- [ ] Create `packages/ui/src/define-page.ts`
- [ ] `definePage(path?, options)` (ADR-0014):
  - Discovered pages: `definePage({ load, render })` — route derived from file
  - Additive pages: `definePage(path, { load, render })` — explicit path wins
  - `{ load, render }` — no `layout` option (ADR-0013)
  - `load(ctx)` — prefetch data on server (or client)
  - `render({ ...loadResult })` — React component
  - Typed by derived path params and load result
- [ ] Create `packages/ui/src/layout-resolution.ts`
- [ ] Layout resolution (ADR-0013):
  - `root.tsx` wraps every page
  - Path-mirrored files scope their subtree (`admin/users.tsx` →
    `/admin/users/**`)
  - Deepest path match wraps first; ancestors compose outward
  - Renderer injects `{ children, session, ...ctx }` props (`LayoutProps`)
- [ ] Pages participate in the request pipeline (same as routes)

### Documentation

- `docs/framework/12-ui.md#pages-and-server-rendering` — definePage
- `docs/framework/12-ui.md#file-based-routing` — file-derived routes (ADR-0014)
- `docs/framework/12-ui.md#layouts` — layout resolution

### Commit

```
feat(ui): implement definePage and layout resolution
```

---

## Batch 4.3 — `@kwiva/client`: client singleton + typed proxy

**Skills:** `clean-architecture`, `typescript-advanced-types`, `api-and-interface-design`

**Description:** Implement the config-built `client` singleton in the
standalone `@kwiva/client`
package (ADR-0013; ADR-0012 — ADR-0006's factory superseded): a typed proxy
over the app's routes,
with WS support. The transport is Eden Treaty and is sealed inside this
package.

### Checklist

- [ ] Install `@elysia/eden` (version-lockstep with Elysia) and
      `@tanstack/react-query` in `packages/client`
- [ ] Create `packages/client/src/client.ts`
- [ ] `ClientConfig` type + `buildClient(config)`:
  - Config: `{ headers?, credentials?, fetch?, baseUrl?, onError?, websocket? }`
    (from `src/config/client.ts`)
  - WebSocket options: `{ url, reconnect: { enabled, delay, maxAttempt }, headers }`
  - Returns a proxy over the app's routes; exported as the `client` singleton
- [ ] Route proxy: `client.Posts.get({ params: { id } })` → typed fetch over
      Eden Treaty (ADR-0012)
- [ ] Per-call option overrides
- [ ] Error handling: throw on non-success with framework error shape
- [ ] WS transport: RPC calls over WebSocket use same typed interface
- [ ] Export `client`, `ClientConfig`, and types from
      `packages/client/src/index.ts`
- [ ] Verify engine-seal test passes (`@elysia/eden` only in `@kwiva/client`)

### Documentation

- `docs/framework/09-client.md#the-client` — singleton + config
- `docs/framework/09-client.md#configuration` — config table
- `docs/framework/09-client.md#websocket` — WS connection
- `docs/framework/adr/ADR-0013-convention-based-assembly.md` — client design
- `docs/framework/adr/ADR-0012-client-stack.md` — Eden + TanStack Query

### Commit

```
feat(client): implement config-built client singleton with typed proxy
```

---

## Batch 4.4 — `@kwiva/client`: data hooks + WebSocket hooks

**Skills:** `react-modernization`, `react-state-management`

**Description:** Implement the four data hooks (useList, useResource,
useMutation, useInfiniteList), invalidate, and WebSocket hooks
(useWsSubscription, useConnectionState) in `@kwiva/client`. The data hooks
are backed by TanStack Query (ADR-0012) — app code sees only Kwiva hooks.

### Checklist

- [ ] Create `packages/client/src/hooks/use-list.ts`
- [ ] Create `packages/client/src/hooks/use-resource.ts`
- [ ] Create `packages/client/src/hooks/use-mutation.ts`
- [ ] Create `packages/client/src/hooks/use-infinite-list.ts`
- [ ] Create `packages/client/src/hooks/invalidate.ts`
- [ ] Each data hook:
  - Keys by route id + arguments (shared cache entries)
  - Stale-while-revalidate semantics
  - `refetch()` force refresh
  - `invalidate(key)` mark stale
- [ ] Mutations invalidate dependent paths (default: route family)
- [ ] SSR hydration support: server prefetch binds initial data
- [ ] Create `packages/client/src/hooks/use-ws-subscription.ts`
- [ ] `useWsSubscription(subscribe)` — `rpc` argument is the `client` singleton
      (no client parameter, ADR-0013):
  - Returns `{ data, error, status }`
  - Status: `'idle'` | `'active'` | `'error'` | `'completed'`
  - Auto re-subscribe on reconnect
  - Abort teardown on unmount
- [ ] Create `packages/client/src/hooks/use-connection-state.ts`
- [ ] `useConnectionState()`:
  - Returns `{ status }` where status: `'connecting'` | `'connected'` | `'disconnected'`
- [ ] Export all hooks from `packages/client/src/index.ts`
- [ ] Verify engine-seal test passes (`@tanstack/*` only in `@kwiva/client`)

### Documentation

- `docs/framework/09-client.md#data-hooks` — hook set
- `docs/framework/09-client.md#refetch-and-staleness` — cache semantics
- `docs/framework/09-client.md#usewssubscription` — subscription hook
- `docs/framework/09-client.md#useconnectionstate` — connection state
- `docs/framework/adr/ADR-0012-client-stack.md` — TanStack Query backing

### Commit

```
feat(client): implement data hooks and WebSocket subscription hooks
```

---

## Batch 4.5 — Server rendering + hydration + exports

**Skills:** `nextjs-app-router-patterns` (reference)

**Description:** Implement SSR pipeline, hydration, and finalize all exports.

### Checklist

- [ ] Create `packages/ui/src/renderer.ts`
- [ ] SSR pipeline:
  - Match page route through the derived registry (ADR-0014)
  - Run `load` server-side
  - Render React to HTML string
  - Embed loaded data for hydration
- [ ] Client-side hydration:
  - Initialize data hooks from server-prefetched data
  - Resume with SWR semantics
- [ ] HTML shell: `<!DOCTYPE html>`, `<head>`, `<body>` structure
- [ ] Export from `packages/ui/src/index.ts`:
  `definePage`, `LayoutProps` (layout components are app code, not exports)
- [ ] Verify engine-seal test passes (renderer sealed behind `@kwiva/ui`)
- [ ] Verify graph gate passes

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
bun test test/functionality/
```

Create changesets: `@kwiva/ui` — minor bump — "Pages, layout resolution, and SSR.";
`@kwiva/client` — minor bump — "Typed client, data hooks, WebSocket hooks."

### What DONE looks like

- `@kwiva/cli` wires the dev server, build pipeline, and test runner
- `packages/ui/src/define-page.ts` exports `definePage`
- `packages/ui/src/layout-resolution.ts` resolves `src/ui/layouts/` by path
- `packages/client/src/client.ts` exports the config-built `client` singleton
  with WS support
- `packages/client/src/hooks/` exports all data hooks + WS hooks
- `packages/ui/src/renderer.ts` exports SSR pipeline
- Renderer engine sealed behind `@kwiva/ui`
- Eden and TanStack Query sealed behind `@kwiva/client`
- All type-check and pass tests
- Engine-seal and graph gates pass
- Changesets created
