# Architectural principles

> The principles that govern every decision in this docset. Each has a
> rationale, a concrete implication, and a failure mode it prevents.

## P1. Fetch-native, Bun-first

**Rule.** The HTTP core speaks `Request`, `Response`, `Headers`, `URL`,
`ReadableStream`, `AbortSignal`, and Bun's server primitives. No custom HTTP
request object, no Node compatibility layer, no multi-runtime adapter in v1.

**Rationale.** The platform already defines the contract. Every wrapper is an
allocation and a translation layer to debug.

**Prevents.** The "framework request object" anti-pattern (Express `req`/`res`).

## P2. Compile at startup, execute at request time

**Rule.** Anything derivable from the route/unit graph is computed once during
application initialization: route matching, middleware chains, schema
compilers, dependency graphs, serializers. The request path may only do work
that depends on the request.

**Rationale.** A framework's startup budget is generous; its per-request
budget is not. Elysia, Fastify and Nitro all precompute; this is the defining
performance principle of modern frameworks.

**Prevents.** Per-request reflection, per-request schema parsing, per-request
middleware array walks, per-request string building of route patterns.

## P3. One dispatch pipeline

**Rule.** There is exactly one request dispatch path. If an engine (Elysia)
also has a router and lifecycle, Kwiva either uses it _or_ replaces it, never
layers a second full pipeline on top.

**Rationale (Verified).** The current design mounts each Kwiva route on Elysia
and then runs the entire Kwiva pipeline inside `beforeHandle`
(`packages/http/src/server/mount.ts:88-105`), so every request passes through
two dispatch systems. The measured result is a 2.5–4× throughput gap against
bare Bun/Elysia (`06-performance/`).

**Prevents.** Double routing, double context construction, double error paths.

## P4. Explicit typed providers over reflection containers

**Rule.** Dependencies are values and factory functions with TypeScript
inference. No decorators, no `reflect-metadata`, no runtime constructor
introspection. A container, if any, is a registry of named factories with
declared lifetimes.

**Rationale.** Reflection is slow at boot, opaque on failure, and forces
experimental compiler settings. TypeScript can express the dependency graph
statically.

**Prevents.** The NestJS tax without rejecting NestJS's good idea (module
boundaries and test overrides).

## P5. Modules are visibility boundaries

**Rule.** A module declares what it provides and what it exports; unexported
providers are invisible to importers. Folder convention is discovery, not
encapsulation.

**Rationale.** Without visibility, "module" is a synonym for "folder".
NestJS's module graph works because imports/exports are enforced.

**Prevents.** Accidental coupling across feature areas.

## P6. Definitions are data; factories are identity

**Rule.** `defineX` returns a plain, inspectable definition record. Behavior
lives in composers that consume definitions at boot. The `make:` generator
produces the same shape a developer would write by hand.

**Rationale.** Data can be validated, composed, projected, tested and
serialized. Classes with hidden state cannot be inspected without instantiation.

**Prevents.** The "factory that secretly boots something" problem (import-time
side effects).

## P7. Engines are sealed

**Rule.** Every external engine is imported by exactly one `@kwivajs/*` package.
App code imports only `@kwivajs/*`. The engine's types never leak through public
barrels.

**Rationale.** Replaceability. Elysia 2 is in RC today
(`packages/http/package.json`); the framework must be able to change engines
without breaking app code.

**Prevents.** Vendor lock-in at the app layer; type leakage from third parties.

## P8. The dependency graph is acyclic and directed

**Rule.** `@kwivajs/*` packages form a DAG. `core` depends on no `@kwivajs/*`
package. Optional integrations are leaves. Nothing depends on the CLI.

**Rationale (Verified).** Enforced by `test/functionality/graph.test.ts` today;
this principle should survive any redesign.

**Prevents.** Circular initialization, duplicated engines, coupled releases.

## P9. Context is a request, not a service locator

**Rule.** The request context contains request-derived data and a small,
typed set of helpers. Application services are accessed through explicit
imports or a typed registry field, not by arbitrary `ctx.get("anything")`.

**Rationale.** A context that can contain everything has no type and no meaning.
Extension must remain typed and additive.

**Prevents.** The Elysia/Express "decorate the context with the world" pattern.

## P10. Lifecycle is explicit and resource-safe

**Rule.** Every resource acquired has an owner and a disposer. Initialization
is ordered and two-phase where needed (register → boot). Shutdown runs
disposers in reverse, drains in-flight work, and never aborts on the first
failure.

**Rationale (Verified).** Today `Kernel.dispose()` has no `try/catch` around
disposers (`packages/core/src/app/kernel.ts:121-125`), and cache/KV/rate-limit
state is process-global.

**Prevents.** Connection leaks, half-shutdown servers, tests that leak state.

## P11. One error contract

**Rule.** Framework, HTTP, validation, database and application errors all
normalize to one shape with a stable code, an HTTP status, optional field
errors, a request id and a cause. Error middleware is a phase, not an
afterthought.

**Rationale.** Debuggability and client consistency.

**Prevents.** Different error JSON per subsystem.

## P12. Standard Schema, not a schema engine

**Rule.** Validation consumes `~standard` (Valibot, Zod, ArkType, Effect).
Kwiva does not build its own validator in v1. Schemas are compiled/cached at
route registration.

**Rationale.** Interoperability without ownership; `@kwivajs/http` already seals
Valibot (`packages/http/package.json`).

**Prevents.** A proprietary schema DSL and a second source of type truth.

## P13. Types are a product surface with a budget

**Rule.** Public types are designed, tested (positive and negative), and
measured for compiler cost. No deeply recursive generic chains without a
benchmark; no `any` in public positions; internal engine types never appear in
public signatures.

**Rationale.** Elysia's inference is excellent and famously expensive. A
framework that makes `tsc` slow has failed DX even with perfect autocomplete.

**Prevents.** "Type-level programming" that only its author can maintain.

## P14. Optional layers stay off the hot path

**Rule.** Installing the ORM, auth or panel must not add work to a plain HTTP
request. Composition is explicit: features are registered as units, and their
hooks run only for routes that use them.

**Rationale.** Batteries-included must not mean batteries always on.

**Prevents.** Global middleware for every subsystem.

## P15. Build-time tooling owns discovery, generation and deployment

**Rule.** Discovery, route-table generation, code generation, type declaration
emission and production builds are tooling concerns (CLI / build), not runtime
concerns. Runtime reads a generated or assembled manifest.

**Rationale.** Nitro's core lesson; also how Laravel's `route:cache` works.

**Prevents.** Filesystem scanning and dynamic imports in production boot.

## P16. Backward compatibility is not a goal before v1

**Rule.** Pre-1.0, a better API replaces a worse one. Deprecation shims exist
only when they cost nothing.

**Rationale (Verified).** The current v1 claims are already ratified while the
tree has 172 modified and 124 deleted files. Freezing flawed APIs now would
freeze the flaws.

**Prevents.** Architectural debt carried into the stable release.

## P17. Every package justifies its existence

**Rule.** A package exists when it owns a meaningful boundary: a sealed engine,
an optional capability, or a stable public contract. Otherwise the code lives
inside the package that owns the concern.

**Rationale.** Package fragmentation multiplies builds, versions, docs and
import decisions.

**Prevents.** 30 packages where 8 boundaries exist.

## P18. Testability without a port

**Rule.** Every layer can be exercised in-process: the server exposes
`handle(request)`, the database supports an embedded driver, the container
supports overrides, and time/IO seams are injectable.

**Rationale.** Fast tests shape the architecture (NestJS's testing module is
the payoff of its DI design).

**Prevents.** Tests that need a listening socket and a real database to assert
one branch.
