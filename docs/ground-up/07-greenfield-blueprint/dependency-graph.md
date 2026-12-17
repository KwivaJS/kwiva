# Dependency graph (greenfield)

> The target `@kwivajs/*` graph. Changes vs the current graph are listed after the diagram.

```mermaid
graph TD
  core
  http --> core
  data --> core
  events --> core
  jobs --> core
  mail --> core
  storage --> core
  client --> core
  ui --> core
  ui --> http
  auth --> core
  auth --> http
  auth --> data
  mcp --> auth
  mcp --> http
  mcp --> data
  panel --> http
  panel --> data
  panel --> jobs
  panel --> ui
  panel --> ui-kit
  jobs-pg-boss --> jobs
  mail-resend --> mail
  workflows --> core
  testing --> core
  testing --> http
  testing --> data
  testing --> auth
  testing --> events
  testing --> jobs
  testing --> mail
  testing --> mcp
  testing --> panel
  testing --> storage
  testing --> ui
  testing --> client
  cli --> testing
  cli --> auth
  cli --> client
  cli --> core
  cli --> data
  cli --> events
  cli --> http
  cli --> jobs
  cli --> mail
  cli --> mcp
  cli --> panel
  cli --> storage
  cli --> ui
  cli --> ui-kit
  cli --> workflows
```

## Changes vs current

| Edge               | Current                           | Greenfield                                        | Why                                                                                                |
| ------------------ | --------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `http → data`      | yes                               | **no**                                            | HTTP engine must not carry the ORM. Auto-REST/model schemas move out or use a structural IR seam.  |
| `http → events`    | yes                               | **no**                                            | WS event bridge moves to events/auth via a typed seam.                                             |
| `ui → http`        | yes (runtime import of `/shared`) | keep, but only the browser-safe `/shared` subpath | Verified: `ui/src/render/route.ts:12` imports `@kwivajs/http/shared`; that subpath is engine-free. |
| `workflows → core` | yes                               | keep, optional                                    | Deferred from v1.                                                                                  |
| `testing → *`      | 13 packages                       | fakes only                                        | Testing stops being the boot seam.                                                                 |

## Invariants

1. `core` has no `@kwivajs/*` dependency.
2. The graph is acyclic.
3. Nothing depends on `cli`.
4. Each engine is imported by one package.
5. `http` depends only on `core`.
6. `testing` is not a runtime dependency of any production package.
7. Optional capabilities are leaves (`jobs-pg-boss`, `mail-resend`, `ui-kit`, `workflows`).

## Allowed vs forbidden

| Allowed                    | Forbidden                              |
| -------------------------- | -------------------------------------- |
| Higher layer → lower layer | Lower → higher (`core → http`)         |
| Adapter → its base package | Base → adapter                         |
| Tooling → everything       | Any package → tooling                  |
| Product → foundation       | Foundation → product                   |
| Peer for optional engines  | Hard dependency for an optional engine |
