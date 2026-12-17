# Dependency graph (current state)

> Built from the 18 `packages/*/package.json` manifests in the working tree
> (Verified, 2026-12-10). Only `@kwivajs/*` edges are shown; external engines are
> listed per package in `package-inventory.md`.

## Edges

```
core          → (none)
events        → core
mail          → core
jobs          → core
storage       → core
workflows     → core
data          → core
client        → core
ui            → core, http
http          → core, data, events
auth          → core, data, http
mcp           → core, data, http, auth
mail-resend   → mail
jobs-pg-boss  → jobs
panel         → core, data, http, jobs, ui, ui-kit
ui-kit        → (none)
testing       → core, http, data, events, auth, jobs, mail, mcp, panel, storage, ui, client, workflows
cli           → core, http, data, events, auth, jobs, mail, mcp, panel, storage, ui, testing, client, workflows
```

## Graph

```mermaid
graph TD
  core
  events --> core
  mail --> core
  jobs --> core
  storage --> core
  workflows --> core
  data --> core
  client --> core
  http --> core
  http --> data
  http --> events
  ui --> core
  ui --> http
  auth --> core
  auth --> data
  auth --> http
  mcp --> auth
  mcp --> http
  mcp --> data
  mail-resend --> mail
  jobs-pg-boss --> jobs
  ui-kit
  panel --> http
  panel --> data
  panel --> jobs
  panel --> ui
  panel --> ui-kit
  testing --> auth
  testing --> client
  testing --> events
  testing --> jobs
  testing --> mail
  testing --> mcp
  testing --> panel
  testing --> storage
  testing --> ui
  testing --> workflows
  cli --> testing
  cli --> auth
  cli --> client
  cli --> events
  cli --> jobs
  cli --> mail
  cli --> mcp
  cli --> panel
  cli --> storage
  cli --> ui
  cli --> workflows
```

## Properties (Verified by inspection)

- **Acyclic.** `core` is the only root and has no `@kwivajs/*` dependency.
- **Depth.** The longest chain is `core → data → http → auth → mcp → testing → cli`
  (7 levels) if `testing` and `cli` are counted as leaves.
- **Fan-in.** `core` is depended on by 14 packages; `http` by 8; `data` by 6.
- **Fan-out.** `cli` depends on 14 packages; `testing` on 13; `panel` on 6.
- **Nothing depends on `cli`** (a gate requirement).
- **`ui-kit` is isolated** (only `panel` uses it).

## Observations (Analysis)

1. `@kwivajs/testing` is an integration hub by design, but it means testing cannot be
   installed without the entire framework. A per-package test helper would be lighter.
2. `@kwivajs/cli` is coupled to nearly everything, so any package change can break the
   CLI; this is the price of generators that must know every construct.
3. `@kwivajs/http` depends on `data` and `events`, which couples the HTTP engine to the
   application stack; a lightweight HTTP app still loads those modules at import time
   if the barrel is used.
4. `panel` and `ui` pull React into the server-side graph through peer/dependency edges.
5. There is no package for `database` separate from `data`, no separate `router`, no
   separate `validation`, and no separate `application` package: the current graph is
   organized by product capability, not by architectural layer.
