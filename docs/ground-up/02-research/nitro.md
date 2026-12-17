# Nitro (stable v2.13.x; v3 in beta)

> Part of the independent ground-up analysis. Nitro is the reference for build-time
> server architecture.

## What Nitro is

The universal server engine from the UnJS team, powering Nuxt and usable standalone.
It is not a router-first framework: it is a **build-time server compiler plus runtime**
that turns a directory of handlers into a deployable server for many platforms.
(Verified 2026-12-10: stable `nitropack` 2.13.x; v3 beta on the main branch; official
README notes v3 with v2 as stable.)

## Architecture

### 1. File-based route discovery

`server/api/*.ts`, `server/routes/*.ts`, `server/middleware/*.ts`, `server/plugins/*.ts`
are scanned at build time. Each file becomes a route or hook with a computed path.
There is no runtime filesystem scanning in production.

### 2. Build-time compilation

Nitro's build (Rollup/Vite-based in v3) produces a server bundle: route table, handler
modules, middleware, plugins, and a platform-specific entry. Auto-imports are resolved
at build time. This enables aggressive tree-shaking and per-platform output.

### 3. Runtime abstraction

On top of H3's event model, Nitro provides:

- runtime config (`useRuntimeConfig`) filled per environment,
- storage (`useStorage`) over unstorage drivers,
- caching (`defineCachedEventHandler`, route rules),
- background tasks (`runTask`) and scheduled tasks,
- hooks (`nitroApp.hooks.hook("request", ...)`),
- prerendering and route rules (`/api/**`: cache headers, ISR, redirects).

### 4. Deployment presets

The same source compiles to Node, Bun, Deno, Cloudflare Workers/Pages, Vercel, Netlify,
AWS Lambda, and more. The preset selects the entry template and output format. The
runtime is adapted at the edges, not in application code.

### 5. Dev server

A Vite-powered dev server with HMR for server handlers, worker isolation, and a
`$fetch`-style internal client.

## What Nitro teaches

1. **Server applications benefit from a build step.** Route discovery, auto-imports,
   config injection, and platform adaptation are compile-time concerns.
2. **A route table is data.** It can be generated, inspected, and optimized.
3. **Runtime config must be injected, not read ad hoc** from `process.env` everywhere.
4. **Storage/cache abstractions with pluggable drivers** are infrastructure, not app code.
5. **Deployment targets are a build concern**; app code should not branch on platform.

## Trade-offs / what not to copy

- Nitro's meta-framework orientation brings many adjacent UnJS conventions; Kwiva
  should adopt the _principle_ (build-time server compilation) without the ecosystem.
- Auto-imports trade explicitness for brevity and can confuse tooling; Kwiva already
  uses explicit imports.
- Presets for 15 platforms contradict Kwiva's Bun-first identity.
- H3's event model is a second abstraction over Fetch; on Bun, the native object is
  enough.

## What Kwiva should adopt / adapt / reject

| Decision | Item                                                  | Why                                   |
| -------- | ----------------------------------------------------- | ------------------------------------- |
| Adopt    | Build-time route discovery and route table generation | Fast startup, inspectable             |
| Adopt    | Runtime config injection                              | Predictable env handling              |
| Adopt    | Pluggable storage/cache drivers                       | Infrastructure boundaries             |
| Adapt    | Presets → one Bun preset + dev/prod modes             | Keep identity                         |
| Adapt    | Background tasks → the jobs package                   | Already a concern                     |
| Reject   | Auto-imports                                          | Explicit imports are better for types |
| Reject   | Multi-platform runtime abstraction                    | Bun-only                              |

## Sources & verification

- Versions: npm metadata via search results (nitropack 2.13.x; v3.0 beta), official
  nitro.unjs.io migration guide, fetched 2026-12-10.
- Architecture: official Nitro documentation concepts; not source-verified here.
