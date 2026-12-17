# Plugin API

> `definePlugin` for framework extensions.

## 1. Definition

```ts
import { definePlugin } from "@kwivajs/core";
import { cors } from "@kwivajs/http";

export const corsPlugin = definePlugin({
  name: "cors",
  requires: [],
  setup(app, options: CorsOptions = {}) {
    const unregister = app.http?.useMiddleware(cors(options));
    return () => unregister?.();
  },
  hooks: {
    onReady(app) {},
    onShutdown(app) {},
  },
});
```

## 2. Contract

| Field                 | Meaning                                                             |
| --------------------- | ------------------------------------------------------------------- |
| `name`                | identity in logs, errors and `about`                                |
| `requires`            | plugin definitions or capability names that must be installed first |
| `setup(app, options)` | runs once at boot; returns a disposer or void                       |
| `hooks`               | `onRegister`, `onBoot`, `onReady`, `onShutdown`                     |

Rules:

- `setup` runs after required plugins and after the kernel services exist.
- Installing the same plugin twice is a no-op by identity (or an error with `allowDuplicate`).
- Order is topological by `requires`, then declaration order.
- Contributions are explicit: middleware, context extension, routes, commands, providers, config schema.
- A plugin cannot replace the request pipeline or monkey-patch the context.

## 3. Usage

```ts
export default defineApp({
  name: "shop",
  plugins: [
    corsPlugin({ origin: ["https://shop.test"] }),
    openapiPlugin({ path: "/docs" }),
    authPlugin(AuthModule),
  ],
});
```

## 4. Scopes

- Global (server middleware, error handlers, context extension).
- Route-scoped (named middleware groups a route opts into).
- Module-scoped (providers exported to importing modules).

Every global contribution appears in `kwiva about` and route metadata where
applicable.

## 5. Plugin vs module vs adapter

|            | Module          | Plugin                     | Adapter               |
| ---------- | --------------- | -------------------------- | --------------------- |
| Author     | app developer   | framework/extension author | infrastructure        |
| Adds       | feature         | runtime capability         | engine implementation |
| Depends on | other modules   | plugins                    | one sibling package   |
| Example    | `BillingModule` | `corsPlugin`               | `jobs-pg-boss`        |

## 6. v1 scope

First-party plugins only (cors, openapi, auth, mcp, panel, jobs). The contract is
public, but third-party plugin distribution is deferred.

## 7. Evaluation

| Criterion     | Assessment                           |
| ------------- | ------------------------------------ |
| Boilerplate   | one definition, setup only           |
| Composition   | requires graph, scoped contributions |
| Runtime       | setup at boot; disposer on shutdown  |
| Debuggability | names, about output, ordering        |
| Extensibility | hooks without pipeline replacement   |
