# Wave 1 · Kernel, runtime scope, DI

> Owner: Agent K. Path: `packages/core/src/**` only.
> Design reference: `03-greenfield-architecture/application-kernel.md`,
> `dependency-injection.md`, `runtime-design.md`, `lifecycle-design.md`.
> **Wave 1 constraint: purely additive.** Do not change existing exports or
> behavior, because `@kwivajs/http` compiles against core in parallel. New modules
> may be unexported until integration.

## 1. Goal

Build the new runtime pieces beside the old kernel so Wave 2 can switch over
without a flag day.

## 2. Deliverables

```
packages/core/src/context/scope.ts
  RuntimeScope, runWithScope, currentScope, deriveScope
packages/core/src/context/scope.test.ts

packages/core/src/app/resources.ts
  ResourceStack: acquire(), disposeAll(), aggregated errors, idempotent
packages/core/src/app/resources.test.ts

packages/core/src/app/providers/
  define-provider.ts   defineProvider, defineService, ProviderDefinition, Lifetime
  graph.ts             resolution graph, cycle detection with full path, visibility
  scope.ts             createRequestScope(plan) → array-indexed instantiation
  *.test.ts

packages/core/src/app/lifecycle.ts
  AppState machine: Defined → Created → Booting → Ready → Listening → Closing → Closed
  phase runner, abort/dispose, idempotent close
packages/core/src/app/lifecycle.test.ts
```

## 3. Interfaces (illustrative, must be compile-plausible)

```ts
// scope.ts
interface RuntimeScope {
  readonly app: AppContext;
  readonly request?: Request;
  readonly tenant?: string;
  readonly auth?: AuthScope;
  readonly transaction?: TransactionScope;
}
function runWithScope<T>(scope: RuntimeScope, fn: () => T): T;
function currentScope(): RuntimeScope | undefined;

// define-provider.ts
type Lifetime = "singleton" | "request" | "transient";
interface ProviderDefinition<T> { readonly lifetime: Lifetime; readonly use: (deps) => T; ... }
function defineProvider<T, D extends Record<string, ProviderDefinition<unknown>>>(
  options: { lifetime?: Lifetime; inject?: D; use: (deps: { [K in keyof D]: Infer<D[K]> }) => T; dispose?: (v: T) => void | Promise<void> }
): ProviderDefinition<T>;

// graph.ts
function resolveGraph(root: ProviderDefinition<unknown>[]): ResolvedGraph; // throws CycleError(path), MissingError(token, owner)

// lifecycle.ts
function createLifecycle(phases): AppLifecycle;
```

## 4. Acceptance

- [ ] `bun test packages/core` green, including existing tests unchanged.
- [ ] No existing file's exported behavior changes (diff of `src/index.ts` is empty).
- [ ] Cycle error prints the full path (`A → B → C → A`).
- [ ] Visibility violation error names module, provider and importer.
- [ ] `disposeAll` continues after a failing disposer and aggregates.
- [ ] `close()` is idempotent and transitions are enforced.
- [ ] Two scopes nested restore the outer scope.
- [ ] A micro-benchmark compares 1 composite scope vs N ALS entries and records the result.

## 5. Hazards

- `AsyncLocalStorage` must be imported from `node:async_hooks` (Bun supports it).
- Do not replace the existing ALS modules in Wave 1; add the composite alongside.
- Keep files ≤400 lines and functions ≤80 lines (the repo gate).
- No new dependency.
