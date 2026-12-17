# 01 — Dependency and Ecosystem Audit

## 1. Installed dependency versions (verified)

| Package         | Version            | Role in `@kwivajs/ui`                             |
| --------------- | ------------------ | ------------------------------------------------- |
| `react`         | 19.3.1 (peer, dev) | element model, hooks, Suspense, context           |
| `react-dom`     | 19.3.1 (peer, dev) | `react-dom/server`, `react-dom/client`            |
| `devalue`       | 6.0.4              | seed + island prop serialization                  |
| `@kwivajs/core` | workspace          | discovery, context, html, guards, standard-schema |
| `@kwivajs/http` | workspace          | request pipeline context and controller surface   |
| `typescript`    | 6.0.3 (dev)        | strict typecheck                                  |
| `happy-dom`     | 21.0.4 (dev)       | DOM tests                                         |
| `bun`           | 1.4.0 (runtime)    | bundler (`Bun.build`), test runner                |

## 2. Source-level findings on the rendering engine

Verified by reading `packages/ui/node_modules/react-dom/package.json`:

- `react-dom/server` has a **Bun-specific export** (`server.bun.js`), selected
  by Bun's `bun` export condition. It exposes `renderToString`,
  `renderToStaticMarkup`, `renderToReadableStream` and
  `renderToPipeableStream`.
- `react-dom/client` exposes `hydrateRoot` / `createRoot`.
- React 19's Fizz renderer supports Suspense streaming through
  `renderToReadableStream`, which is what `render/stream.ts` uses.

Consequences:

- The streaming implementation is built on the supported Fizz API for Bun,
  not a hand-rolled renderer. Good.
- `renderToString` (legacy synchronous renderer) is used for query discovery in
  `render/query-render.ts`. React 19 documents it as legacy/limited: it does
  not support streaming and re-enters the whole tree per pass. This is the
  measured 4-render cost center.
- `hydrateRoot` in React 19 accepts `onRecoverableError`; `hydration.ts` does
  not pass it, so mismatches are console-only.

Not yet inspected at source level: devalue's encoder internals; React's Fizz
implementation. devalue is treated as a contract (`stringify`/`parse`, cycle
support, XSS-safe output per its documentation and the package's own comment).

## 3. Available APIs vs APIs used

| Capability                 | Available (React 19.3.1)                   | Used by `@kwivajs/ui`               |
| -------------------------- | ------------------------------------------ | ----------------------------------- |
| Streaming SSR              | `renderToReadableStream`                   | yes (`render/stream.ts`)            |
| Buffered SSR               | `renderToString`, `renderToStaticMarkup`   | `renderToString` for discovery only |
| Root hydration             | `hydrateRoot(container, element, options)` | yes (`navigation/hydration.ts:364`) |
| Island hydration           | `hydrateRoot` per container                | yes (`islands/hydrate.ts:142`)      |
| Suspense                   | `Suspense`                                 | re-exported (`render/suspense.tsx`) |
| Error boundaries           | class components                           | `pages/error-boundary.ts`           |
| View transitions           | `document.startViewTransition` (platform)  | opt-in flag                         |
| `use()` / async components | React 19                                   | not used by the renderer            |

## 4. Ecosystem comparison (research summary)

Framework ideas evaluated against Kwiva's constraints:

- **TanStack Router** — fully typed file/route trees, search-param schemas,
  loader deps, pending/error boundaries. Idea worth keeping: typed search and
  loader contracts. Not adopted: its route tree is a second router engine.
- **React Router v7 / Remix** — nested route modules with loader/action
  co-location, form actions, error boundaries per route. Idea worth keeping:
  route-level data and boundaries; action model is a product gap for Kwiva.
- **Next.js App Router / Pages Router** — file routing, layouts, metadata API,
  streaming with Suspense, RSC. Ideas: metadata collection before the shell,
  route groups. Not adopted: RSC architecture and its compiler.
- **SolidStart / SvelteKit / Nuxt** — filesystem routes, server functions,
  generated route types. Ideas: single generated manifest, `+layout`-style
  scoping.
- **Astro / Qwik** — islands / resumability. Relevant only if Kwiva's
  hydration model changes; React 19 has no resumability.
- **Hono / Elysia SSR / Nitro** — thin runtime adapters over a web-standard
  Request/Response pipeline. Kwiva already follows this shape through
  `@kwivajs/http`.

## 5. Existing dependency utilization

- `devalue` is used in exactly two places (`render/document.ts`,
  `islands/define-island.ts`); good, single-purpose.
- React DOM server is imported in `render/stream.ts` and
  `render/query-render.ts`; client in `navigation/hydration.ts` and
  `islands/hydrate.ts`.
- `@kwivajs/http/shared` is used for middleware refs and CSP nonce.
- No unused runtime dependency was found in `package.json`.

## 6. Missing capabilities in the current dependency set

- No head-management library (the DOM twin is hand-written). `@unhead/react`
  is a documented alternative requiring an ADR amendment (ADR-0017).
- No bundler inside the UI package; Bun.build lives in the CLI. Correct for a
  library.
- No form/action primitive bridging pages to mutations.

## 7. Dependency replacement opportunities

1. **Query discovery**: replace the `renderToString` multi-pass discovery with
   a single Fizz pass plus Suspense-aware flush, or drop auto-discovery in
   favour of explicit prefetch. This removes the legacy renderer from the
   request path.
2. **Head management**: keep the hand-written twin (it is small and shared with
   the server through `head-fields.ts`) unless metadata requirements grow;
   adopting an engine needs an ADR.
3. **History snapshots**: no library needed; the fix is a smaller snapshot
   (cache key instead of payload).

## 8. Recommendations

- Keep React 19.3.x, devalue and Bun.build.
- Eliminate `renderToString` from the request path (see report 06/13).
- Add `onRecoverableError` to both `hydrateRoot` call sites.
- Do not add a head-management or router dependency; the owned implementations
  are already competitive and sealed correctly.
