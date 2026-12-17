# File ownership matrix (Wave 1)

> One owner per path. Any edit outside a column requires the integrator.

| Path                             | Agent H (HTTP) | Agent K (Kernel) | Agent D (Data) | Integrator  |
| -------------------------------- | -------------- | ---------------- | -------------- | ----------- |
| `packages/http/src/**`           | **owner**      | no               | no             | review only |
| `packages/core/src/**`           | no             | **owner**        | no             | review only |
| `packages/data/src/**`           | no             | no               | **owner**      | review only |
| `packages/*/package.json`        | no             | no               | no             | **owner**   |
| `package.json`, `tsconfig*.json` | no             | no               | no             | **owner**   |
| `test/functionality/**`          | no             | no               | no             | **owner**   |
| `docs/**`                        | no             | no               | no             | **owner**   |
| `bench/**`, `scripts/**`         | no             | no               | no             | **owner**   |
| `examples/**`                    | no             | no               | no             | **owner**   |

## Why these boundaries

- HTTP and core are coupled by types; changing both concurrently would make failures unattributable. Wave 1's kernel work is **purely additive** (new modules, no public API change), so HTTP can keep compiling against the existing core.
- Data is independent of both during Wave 1 (its fixes are internal to the package).
- Root-level gates and snapshots must be updated once, after all agents land, by the integrator.

## Agent output contract

Each agent reports:

```
Files changed:      <list>
Tests added/changed: <list>
Package test result: <pass/fail + counts>
Typecheck result:    <pass/fail>
Public API changes:  <none | list>
Cross-package needs: <none | description>
Risks / notes:       <...>
```
