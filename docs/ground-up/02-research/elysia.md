# Elysia (stable 1.4.x; 2.0 in RC)

> Version facts verified 2026-12-10: stable line 1.4.x (1.4.32 installed locally;
> 1.4.29 reported as the npm `latest` from June 2026), v2 in beta/RC. The Kwiva
> repository itself depends on `elysia@2.0.0-rc.7`. Architecture below is analysis of
> the documented design, not a source audit.

## What Elysia is

A Bun-first HTTP framework built directly on `Bun.serve`, with method-chained route
definitions, schema-driven validation, and end-to-end type inference (Eden Treaty).

## Architecture

### 1. Runtime foundation

Elysia wraps `Bun.serve` and uses the Fetch `Request`/`Response` pair. WebSocket
support comes from Bun's `server.upgrade`, with Elysia adding typed message maps.
There is no Node HTTP compatibility layer in the Bun path.

### 2. Registration and compilation

The public API is a chain of immutable-ish builder calls: `.get(path, handler, hooks)`
returns a new Elysia type carrying the accumulated schema. Registration records routes
and hooks; at the first request (or `.compile()`), Elysia performs **AOT compilation**
of the route table into an optimized dispatch function. This is the central design
idea: pay type-level and code-generation costs once, then run a specialized handler.

### 3. Lifecycle hooks

Elysia exposes named phases: `onRequest`, `parse`, `transform`, `beforeHandle`,
`afterHandle`, `mapResponse`, `onError`, `onAfterResponse`, plus `derive`/`resolve`
(context extension) and `macro` (hook bundles). Hooks can be local, scoped to the
plugin, or global. This is the clearest lifecycle vocabulary of any Bun framework.

### 4. Plugin encapsulation

A plugin is an Elysia instance mounted with `.use()`. Encapsulation is governed by
scope: `local` (plugin only), `scoped` (plugin + children), `global` (everywhere).
`dedupe` prevents a plugin from applying twice.

Lesson: **plugins need explicit scope semantics**, otherwise "did my middleware run?"
becomes unanswerable.

### 5. Validation and types

Historically TypeBox; since 1.4, Standard Schema support means Zod/Valibot/ArkType
work with the same inference. Schemas are declared per route (`body`, `query`,
`params`, `headers`, `response`) and also feed OpenAPI generation.

### 6. Type system

Elysia's types are famously ambitious: route definitions accumulate into a schema
generic, hooks transform context types, and Eden Treaty maps server routes to a
client. The trade-off is type-checking cost and occasional inference cliffs, which
is why "excellent autocomplete but slow tsc" is a real concern for large apps.

## What Elysia teaches

1. **Bun-native means native HTTP objects, not a compatibility layer.**
2. **AOT route compilation is the right performance model.**
3. **Named lifecycle phases beat an anonymous middleware list.**
4. **Plugin scope must be explicit.**
5. **Schema-first routes can drive validation, types, and OpenAPI from one source.**

## Trade-offs

- Beta churn: Kwiva pins an RC because no stable v2 exists (a real risk).
- Type-level magic can be hard to debug and expensive to compile.
- Hooks can run in several places (local/scoped/global), so the effective pipeline is
  not obvious from a route definition.
- Framework-specific APIs leak into app code unless sealed (Kwiva seals them).

## What Kwiva should adopt / adapt / reject

| Decision | Item                                                         | Why                                   |
| -------- | ------------------------------------------------------------ | ------------------------------------- |
| Adopt    | Fetch-native HTTP on Bun                                     | No compatibility tax                  |
| Adopt    | AOT compilation of the route table                           | Startup-time work, request-time speed |
| Adopt    | Named lifecycle vocabulary                                   | Debuggability                         |
| Adopt    | Explicit plugin scope                                        | Predictable composition               |
| Adapt    | Schema-first contracts → Standard Schema only                | Avoid a proprietary schema engine     |
| Reject   | Deep type-level accumulation as the only inference mechanism | Compiler cost at scale                |
| Reject   | Leaking the engine's API to app code                         | Replaceability                        |

## Sources & verification

- Versions: local install (elysia 1.4.32), npm metadata via search results, and
  `packages/http/package.json` in this repo (2.0.0-rc.7).
- Architecture: documented Elysia concepts; not source-verified in this session.
