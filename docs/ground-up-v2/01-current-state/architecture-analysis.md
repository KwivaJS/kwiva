# Architecture analysis (current state)

> Verified 2026-12-15 from source. Primary evidence: `packages/core/src/app/*`,
> `packages/http/src/engine/*`, `packages/http/src/server/*`, package manifests.

## 1. Shape: five composition stages

| Stage      | What happens                                                                                                                                | Owner  | Evidence                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------- |
| Definition | `defineApp(...)` returns a plain `AppDefinition` record; `defineX` factories return records, not classes.                                   | `core` | `app/define-app.ts:105-146`                         |
| Discovery  | Default folders under the app root are scanned, every TS/TSX unit module is dynamically imported, and exports are registered by const name. | `core` | `app/discover.ts:27-41,147-186,201-210`             |
| Assembly   | Modules are discovered and merged; the unit registry, module index, and provider visibility boundaries are produced.                        | `core` | `app/assemble.ts:13-18`, `app/assemble-modules.ts`  |
| Instance   | `createApp` builds a lifecycle, a provider runtime, and an `AppContext`; it can serve in-process requests without any HTTP engine.          | `core` | `app/app.ts:116-142,209-234`                        |
| Transport  | `HttpKernel` matches and dispatches Fetch `Request`/`Response`; `Bun.serve` exists only in the server bootstrap.                            | `http` | `engine/server.ts:69-99`, `server/server.ts:91-114` |

A legacy facade (`createKernel`) still composes the app, config sections, module
configs, service factories, and unit mounts into a `Kernel` record
(`core/src/app/kernel.ts:20-60,63-122`).

## 2. Architectural invariants observed in the code

1. **Records over classes at the public edge.** `defineApp`, `defineController`,
   `defineContract`, `defineProvider`, `defineModel` all return plain records.
   There are no decorators and no reflection-based metadata.
2. **Convention-based discovery.** `DEFAULT_FOLDERS` maps 13 unit kinds to
   folders (`discover.ts:27-41`); pages and panel nest, everything else is flat
   (`discover.ts:156-157`). A generated-pages folder is scanned in addition
   (`discover.ts:48`).
3. **One registry shape.** `UnitRegistry = Record<UnitKind, RegisteredUnit[]>` with
   `{ name, source, unit, route? }` per entry (`discover.ts:57-68`).
4. **Explicit lifecycle state machine.** `Defined → Created → Booting → Ready →
Listening → Closing → Closed`, with `Booting → Failed`; transitions are
   enforced, `close()` is idempotent, and a boot failure disposes acquired
   resources in reverse order (`lifecycle.ts:13-21,62-71,114-130,136-150`).
5. **One provider runtime per app instance, one request scope per request.**
   `resolveGraph` → `createProviderRuntime` → `runtime.createScope(...)` per
   request, disposed in `finally` (`app.ts:169-188,209-234`).
6. **HTTP engine neutrality.** The kernel core imports only `@kwivajs/core` and
   its own modules, and speaks Fetch types (`engine/server.ts:6-15`). Bun's
   server surface is injected as `KernelServer` (`server.ts:17-24`).
7. **Compile once, dispatch many.** `compileRoute` freezes schemas, chain, hooks,
   and a `plain` boolean; dispatch branches on it (`engine/pipeline.ts:46-66,
86-115,298-313`).
8. **Router precedence is static > param > wildcard at every depth**, with
   backtracking; a top-level static `Map` fast path avoids the radix walk for
   fixed paths, and params are only allocated on dynamic matches
   (`engine/router.ts:1-6,107-153,225-265`).
9. **One `next` closure per request** in the middleware runner, with a strict
   contract: a middleware must call `next()` or return a `Response`
   (`engine/chain.ts:20-47`).
10. **One error boundary per dispatch.** Any throw becomes the error contract;
    a thrown `Response` passes through (`engine/pipeline.ts:304-360`).

## 3. Seams and coupling

| Seam              | Current shape                                                                                                                                                                                                               | Consequence                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Unit registration | `ModelUnit = object`, `ControllerDefinition = object`, … (`define-app.ts:20-36`)                                                                                                                                            | The compiler cannot distinguish a model from a controller; mistakes surface at runtime.                               |
| Context extension | Middleware calls `next(extended?: Partial<HttpContext>)`; the runner `Object.assign`s it (`chain.ts:26-31`)                                                                                                                 | Any middleware can overwrite any context field; no type accumulation.                                                 |
| Context bags      | `state`/`decorate`/`resolve` are `Record<string, unknown>` (`define-app.ts:129-132`)                                                                                                                                        | `ctx.<name>` is not typed from the declaration.                                                                       |
| Two kernels       | `core` `Kernel` (`kernel.ts:51-60`) and `http` `HttpKernel` (`engine/server.ts:43-67`)                                                                                                                                      | Same name, different responsibilities; `createKernel` wraps `createApp`.                                              |
| Two scope systems | Composite `RuntimeScope` ALS (`context/scope.ts:20-37`) plus per-concern ALS modules (`request-als.ts`, `context-als.ts`, `auth-als.ts`, after-response) still entered by the HTTP pipeline (`pipeline.ts:255-257,348-351`) | A request can enter several ALS entries; the migration described in `scope.ts:8-10` is not complete in the HTTP path. |
| Package edges     | `http → data + events`; `auth → data + http`; `panel → 7`                                                                                                                                                                   | The HTTP runtime package also owns integration concerns.                                                              |

## 4. What the architecture does well

- **Deterministic resource ownership.** The lifecycle + resource stack is a real
  design, not an ad-hoc disposer list.
- **A genuinely engine-neutral HTTP core.** Bun appears only at the transport edge,
  which makes in-process `handle()` and tests natural.
- **Compile-once execution.** Route compilation, a static fast path, and a `plain`
  branch are the right primitives for a high-performance engine.
- **No reflection.** Composition is explicit records and functions, which is
  friendly to TypeScript inference and Bun.
- **In-process request parity.** Tests, SSR, and background work use the same
  request scope as the server.

## 5. Structural concerns

1. **Startup is proportional to the app tree.** Every unit file is dynamically
   imported during discovery (`discover.ts:160-163`); there is no manifest or
   build-time index.
2. **Typed units stop at the seam.** The runtime registry is powerful, but the
   type layer deliberately erases unit identity (`object`).
3. **The context is a wide mutable object.** Middleware extension is unscoped and
   untyped; `Partial<HttpContext>` permits overwriting core fields.
4. **Multiple ambient scope mechanisms coexist.** Correctness is likely, but the
   mental model and per-request cost need measurement.
5. **Kernel duplication.** `createKernel` and `createApp` overlap; the legacy
   facade adds services and mounts on top of the app runtime.
6. **Integration weight inside `http`.** Auto-REST, OpenAPI, auth integration and
   events live in the HTTP package (`server/boot.ts:38-81`).

## 6. Questions the greenfield design must answer

- Should the kernel live in `core`, in a separate `app` package, or stay split?
- Should discovery be runtime, build-time, or both?
- Can unit seams be typed without closing a package cycle (declaration merging)?
- Should context be a class, a plain record, or a narrow typed object composed per
  middleware, and how is that typed end to end?
- Should the HTTP package depend on `data`/`events` at all?
- Which of the two scope mechanisms survives?

These feed `03-greenfield-architecture/` and the full-chain type work in
`12-e2e-types/`.
