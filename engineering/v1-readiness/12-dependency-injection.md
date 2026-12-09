# 12 — Dependency injection: does Kwiva need a container?

**Spec baseline:** [`ADR-0008`](../../docs/framework/adr/ADR-0008-laravel-shaped-apps-defineservice.md),
[`docs/engineering-coding-standard.md` rule 2](../../docs/engineering-coding-standard.md),
Laravel container and NestJS providers from [02-competitive-analysis.md](02-competitive-analysis.md)

## Current implementation (evidence)

- `defineService(factory)` returns `{ create: (context) => factory({ context }) }`
  (`core/src/app/define-service.ts:46-52`). Const name is the identity, bound by
  discovery or `createKernel` via `bindServiceName` (`:32-43,87-90`).
- `instantiateServices` iterates factories and calls `create(app)` once at boot,
  storing results in a plain object (`:69-81`).
- `loadService(Factory, source?)` looks up by WeakMap name in
  `context.services`, taking context from an explicit argument or ambient ALS
  (`currentContext()`, `:83-98`); it throws a descriptive error when unavailable
  (`:104-123`). `maybeLoadService` is the non-throwing variant.
- `AppContext` has `services: S`, `state`, `decorate`, `resolve`, `logger`,
  `config` and an optional `permissions` seam (`context.ts:26-35`).
- `Resolver` pairs run on every request in `applyResolvers`
  (`http/pipeline/before-handle.ts:62-72,114-115`).
- Kernel accepts explicit `services` overrides, enabling test overrides at
  composition time (`kernel.ts:27-28,87-90`).

## What this provides

Singleton services with typed inference, explicit overrides at boot, and an
ambient lookup that avoids threading context through every function. This is a
legitimate, lean design — closer to AdonisJS's "no DI container to configure"
than to NestJS. It satisfies most real application needs.

## What it does not provide

| Capability                                   | Status  | Why it matters                                                                |
| -------------------------------------------- | ------- | ----------------------------------------------------------------------------- |
| Constructor/parameter injection              | Absent  | Services close over `context`; no declarative dependency list                 |
| Transient/request scopes                     | Absent  | All services are boot singletons; `resolve` is the only per-request hook      |
| Circular dependency detection                | Absent  | Services resolve lazily at call time, so cycles manifest as runtime recursion |
| Optional dependencies                        | Partial | `maybeLoadService` covers lookup, not graph-level optionality                 |
| Compile-time dependency metadata             | Absent  | WeakMap name binding is runtime-only                                          |
| Typed service bag in `AppContext` by default | Partial | `ServiceBag = Record<string, unknown>` unless the app threads a generic       |

## Recommendation R-08 — decide the DI model explicitly

**Recommendation:** Do not build a NestJS-style container for v1. Formalize
Kwiva's current model as "explicit composition with boot singletons and
per-request resolvers", and tighten its type surface.

- **Category:** application architecture / public API.
- **Current implementation:** boot-instantiated factory bag + WeakMap identity +
  ALS lookup.
- **Evidence:** `define-service.ts:15-123`, `context.ts:26-35`, `kernel.ts:83-94`,
  `before-handle.ts:62-72`.
- **Problem:** The half-way state — container-like vocabulary ("services",
  "resolvers", "injection") without container semantics — invites comparison
  with NestJS and disappointment.
- **Impact on developers:** Clear mental model = faster onboarding; ambiguity
  causes questions like "where is `ctx.services`?" (actually found during
  benchmarking).
- **Architectural implications:** Keeps `core` framework-independent and
  acyclic; avoids reflection/metadata; preserves explicit initialization.
- **Reference framework inspiration:** AdonisJS ("no DI containers to
  configure") + Laravel's container _semantics_ (singleton, explicit override)
  without PHP magic.
- **Proposed approach:** Publish a one-page DI contract: services are singletons
  created at boot; dependencies are resolved by importing the factory and
  calling `loadService` or by closing over `context`; request-scoped values use
  `resolve`; tests override with `createKernel({ services })`. Give
  `AppDefinition.services`/`resolve` structural types. Document cycles as a
  non-feature and recommend restructuring.
- **Performance implications:** None — this is documentation and typing.
- **Type-safety implications:** `ServicesOf<F>` already infers correctly; the
  default generic should be tightened where practical.
- **DX benefits:** One answer to "how do I inject X?".
- **Breaking changes:** None if limited to docs/types; renaming vocabulary is a
  post-v1 decision.
- **Implementation complexity:** Low.
- **Priority:** P1.
- **v1.0 requirement:** Yes — as documentation and typed seams, not a runtime
  container.
- **Acceptance criteria:** DI contract section in `docs/framework/`; typed unit
  seams; example app that demonstrates boot override and per-request resolver;
  no new engine or package.

## Deferred container work (P3)

If a future Kwiva needs real scopes, the clean path is a typed provider registry
with explicit `singleton/scoped/transient` lifetimes, cycle detection at boot,
and no decorators. It must not be started before v1. See
[21-deferred-features.md](21-deferred-features.md).

Cross-references: [06-developer-experience.md](06-developer-experience.md),
[11-application-architecture.md](11-application-architecture.md).
