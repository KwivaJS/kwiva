# Runtime data flow

> Where work happens: import, definition, application init, server startup,
> request, shutdown.

## 1. Application initialization

```mermaid
sequenceDiagram
  participant Dev as bootstrap/app.ts
  participant K as Kernel
  participant D as Discovery
  participant P as Providers
  participant R as Resources
  Dev->>K: defineApp(...)
  K->>K: load + validate config
  K->>D: discover units/modules
  D-->>K: registry (deterministic)
  K->>P: register + resolve graph
  P-->>K: provider plan
  K->>K: instantiate eager singletons
  K->>R: connect DB/cache/storage/queue
  R-->>K: disposers registered
  K->>K: compile routes + middleware
  K-->>Dev: AppInstance (Ready)
```

## 2. Route registration and compilation

```mermaid
sequenceDiagram
  participant C as Controller
  participant M as Manifest
  participant RT as Router
  participant MW as Middleware
  C->>C: defineController → RouteDefinition[]
  C->>M: bindRouteIds + manifest entries
  M-->>RT: add routes
  C->>MW: resolve refs, expand macros, dedupe
  MW-->>RT: compiled chain per route
  RT->>RT: compile tree + freeze
```

## 3. Request execution (greenfield)

```mermaid
sequenceDiagram
  participant B as Bun.serve
  participant RT as Router
  participant CTX as Context
  participant PL as Pipeline
  participant H as Handler
  participant S as Shaper
  B->>RT: Request
  RT->>RT: match (static map | radix)
  RT->>CTX: create context (1 object, lazy)
  CTX->>PL: parse declared input
  PL->>PL: validate sections
  PL->>PL: middleware pre-pass
  PL->>PL: authorize / permission
  PL->>H: handler(ctx)
  H-->>S: value | Response
  S->>S: transform → output check → status → headers
  S-->>B: Response
```

## 4. Middleware

```mermaid
sequenceDiagram
  participant R as Runner
  participant M1 as mw1
  participant M2 as mw2
  participant H as handler
  R->>M1: run(ctx, next)
  M1->>M2: next()
  M2->>H: next()
  H-->>M2: HANDLER
  M2-->>M1: CONTINUE
  M1-->>R: CONTINUE
  Note over R: short-circuit returns immediately; after-hooks run in a separate phase
```

## 5. Error propagation

```mermaid
sequenceDiagram
  participant H as Handler
  participant EH as onError hooks
  participant C as Contract
  participant L as Logger
  H->>EH: throw error
  EH->>EH: may replace
  EH->>C: normalize → code/status/fields
  C-->>H: ErrorBody Response
  EH->>L: log (cause + stack for 5xx)
```

## 6. Dependency resolution

```mermaid
sequenceDiagram
  participant G as Provider graph
  participant S as Singleton scope
  participant Q as Request scope
  G->>G: boot: indexes + dependency closure
  G->>S: lazy instantiate on demand
  G->>Q: per request: plan for route
  Q-->>Q: array-indexed instantiation
```

## 7. Module initialization

```mermaid
sequenceDiagram
  participant MG as Module graph
  participant M as Modules
  MG->>MG: discover → imports edges → topological order
  MG->>M: validate config (namespaced)
  MG->>M: register providers (ownership)
  MG->>M: resolve graph (visibility enforced)
  MG->>M: onRegister (imports first)
  M-->>MG: ready
  MG->>M: onShutdown (reverse)
```

## 8. Database lifecycle

```mermaid
sequenceDiagram
  participant A as AppInstance
  participant DB as Database handle
  participant Tx as Transaction scope
  A->>DB: connect at boot (no import-time)
  DB-->>A: pool / PGlite
  A->>Tx: transaction(fn)
  Tx->>DB: BEGIN
  Tx->>Tx: savepoints for nested
  Tx->>DB: COMMIT | ROLLBACK
  Tx-->>A: flush afterCommit callbacks
  A->>DB: close at shutdown
```

## 9. Shutdown

```mermaid
sequenceDiagram
  participant A as AppInstance
  participant S as Server
  participant W as Worker
  participant P as Providers
  participant I as Infrastructure
  A->>S: stop accepting
  A->>W: pause / drain
  A->>A: drain waitUntil (timeout)
  A->>P: dispose reverse order
  A->>I: close queues, DB, cache
  A->>A: aggregate failures, mark Closed
```

## 10. Time model

| Work                        | Import | Define | App init | Start | Request | Shutdown |
| --------------------------- | ------ | ------ | -------- | ----- | ------- | -------- |
| Module/unit imports         | ✓      |        |          |       |         |          |
| Factory calls               |        | ✓      |          |       |         |          |
| Config load/validate        |        |        | ✓        |       |         |          |
| Discovery                   |        |        | ✓        |       |         |          |
| Provider resolution         |        |        | ✓        |       |         |          |
| Route compile               |        |        | ✓        |       |         |          |
| `Bun.serve`                 |        |        |          | ✓     |         |          |
| Matching/parsing/validation |        |        |          |       | ✓       |          |
| Middleware/handler          |        |        |          |       | ✓       |          |
| Schema compilation          |        |        | ✓        |       |         |          |
| Draining/disposal           |        |        |          |       |         | ✓        |

The rule: nothing in the Request column may also appear in the App init column.
