# System architecture

> The greenfield layering. Conceptual layers, not packages (packages are decided in
> `07-greenfield-blueprint/package-architecture.md`).

## 1. The layers

```mermaid
graph TD
  L0[L0 Runtime primitives<br/>Bun.serve · Fetch · Streams · AbortSignal]
  L1[L1 HTTP execution engine<br/>server · context · response · errors]
  L2[L2 Routing engine]
  L3[L3 Middleware & composition]
  L4[L4 Application kernel<br/>defineApp · config · modules · providers · lifecycle]
  L5[L5 Data platform<br/>ORM · migrations · search]
  L6[L6 Application services<br/>auth · events · jobs · mail · storage · cache]
  L7[L7 Presentation<br/>ui · client · panel · ui-kit]
  L8[L8 Developer tooling<br/>cli · testing · codegen]

  L0 --> L1 --> L2 --> L3 --> L4
  L4 --> L5
  L4 --> L6
  L6 --> L5
  L7 --> L4
  L8 --> L7
  L8 --> L6
```

## 2. Dependency direction

- Dependencies point **downward**: a higher layer may import a lower one, never the reverse.
- `L0` is the platform; no Kwiva package wraps it unnecessarily.
- `L1–L3` are the HTTP runtime: they must be usable with **no application kernel**.
- `L4` is the application kernel: it composes units but knows nothing about HTTP specifics.
- `L5` (data) depends on `L4` contracts (model IR lives in core) but is optional.
- `L6` services depend on the kernel and may depend on data (auth does).
- `L7` presentation depends on the kernel and HTTP contracts; `ui-kit` is a leaf.
- `L8` tooling depends on everything by necessity; nothing depends on it.

## 3. Two altitudes on one foundation

```
Lightweight:   Bun.serve → L1 → L2 → L3 → handler
Structured:    Bun.serve → L1 → L2 → L3 → L4 (units already compiled) → handler
```

The structured path does not add a second dispatch: the kernel has already
compiled controllers/services into the same route handlers the lightweight path
uses. DI, modules and lifecycle happen at boot; the request path is identical.

This is the central invariant of the whole architecture.

## 4. The kernel is not the server

The application kernel (`L4`) owns definitions, configuration, providers, modules
and lifecycle. The HTTP server (`L1`) is a runtime resource the kernel can start.
This separation allows:

- HTTP-only apps without the kernel;
- console/worker apps without HTTP;
- tests that boot the kernel without a socket;
- multiple apps in one process.

## 5. Boundaries and contracts

| Boundary               | Contract                                     | Owned by                            |
| ---------------------- | -------------------------------------------- | ----------------------------------- |
| Request/Response       | Web Fetch API                                | platform                            |
| HTTP context extension | `RequestContext` + additive typed extensions | core contract, http implementation  |
| Validation             | Standard Schema (`~standard`)                | core helper, engines sealed in http |
| Errors                 | `KwivaError` + `ErrorBody`                   | core                                |
| Model metadata         | frozen `ModelDefinition` IR                  | core                                |
| Unit definitions       | `defineX` records                            | each owning package                 |
| Provider graph         | typed provider definitions + lifetimes       | kernel                              |
| Engine access          | one owning package per engine                | package boundary                    |
| Config                 | typed sections + env refs                    | core                                |
| Client contract        | generated route types                        | cli codegen + client                |

## 6. What is optional

| Capability               | Optional?                     | Consequence                                        |
| ------------------------ | ----------------------------- | -------------------------------------------------- |
| HTTP server              | yes (kernel can run headless) | jobs/console/tests don't need a port               |
| Application kernel       | yes (lightweight HTTP)        | no modules/DI                                      |
| Data/ORM                 | yes                           | no database import                                 |
| Auth                     | yes                           | HTTP has no auth dependency (permission seam only) |
| Events/jobs/mail/storage | yes                           | independent packages                               |
| UI/client/panel          | yes                           | API-only apps don't install React                  |
| CLI/testing              | dev only                      | not runtime dependencies of app code               |

## 7. Package graph invariants

1. `core` has no `@kwivajs/*` dependency.
2. No cycles.
3. Nothing depends on `cli`.
4. An engine is imported by exactly one package.
5. Optional packages are leaves or near-leaves; the kernel never imports them.

These are the same invariants the current repo already enforces with gates; the
greenfield design keeps them and adds "no package may depend on `testing` at
runtime".

## 8. Open questions

- **Q-S1.** Should `http` depend on `data` (auto-REST, OpenAPI model schemas) or
  should that integration live in a separate package? Greenfield: `http` must not
  depend on `data`; auto-REST belongs to an integration package or the app layer.
- **Q-S2.** Should the kernel live in `core` or a separate `app` package?
  (Discussed in `07-greenfield-blueprint/package-architecture.md`.)
