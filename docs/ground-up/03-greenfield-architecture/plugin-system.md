# Plugin system

> Greenfield design. Current state: no first-class plugin concept; engines and
> extensions are wired ad hoc through boot functions in `@kwivajs/testing`.

## 1. Module vs plugin vs adapter

| Concept | Purpose                                    | Owns                                                        | Example                                     |
| ------- | ------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------- |
| Module  | Application feature boundary               | Providers, controllers, config                              | `BillingModule`                             |
| Plugin  | Framework extension that hooks the runtime | Boot hooks, server middleware, context extensions, commands | `corsPlugin`, `openapiPlugin`, `authPlugin` |
| Adapter | Implementation of an engine contract       | One external engine                                         | `jobs-pg-boss`, `mail-resend`               |

A plugin is trusted code that participates in the framework's lifecycle. A
module is application code. An adapter is infrastructure.

## 2. Definition

```ts
export const openapiPlugin = definePlugin({
  name: "openapi",
  requires: ["http"],
  setup(app, options) {
    const routes = app.http?.routes;
    mountOpenApi(routes, options);
    return () => unmountOpenApi();
  },
  hooks: {
    onReady(app) {},
    onShutdown(app) {},
  },
});
```

Rules:

- `setup` runs once at boot, after the services it requires exist.
- `setup` returns an optional disposer; the lifecycle owns it.
- `requires` declares dependencies on other plugins or capability names; the
  boot order is topological and cycles are boot errors.
- Plugins are identified by object identity; installing twice is a no-op or an
  error (explicit `allowDuplicate`).
- A plugin can add server-level middleware, context extensions, routes, commands,
  providers and config sections.
- A plugin cannot replace the request pipeline.

## 3. Scopes

Plugin contributions are scoped:

- **Global**: server middleware, error hooks, context extensions.
- **Route-scoped**: middleware groups a route must opt into by name.
- **Module-scoped**: providers exported to importing modules only.

A plugin that silently applies to every route is a source of invisible behavior;
the effective middleware chain must appear in `route:list`.

## 4. Ordering

Plugin order is determined by:

1. `requires` edges (topological).
2. Declaration order for independent plugins.

The resolved order is logged at debug level and available via `kwiva about`.

## 5. Lifecycle

Plugins participate in the same phases as modules:

| Phase    | Plugin work                                           |
| -------- | ----------------------------------------------------- |
| register | add providers, config schema, context extension types |
| boot     | install runtime hooks, mount routes, connect engines  |
| ready    | start background workers if any                       |
| shutdown | stop workers, flush, dispose                          |

## 6. Examples in v1

| Plugin    | Contribution                                       |
| --------- | -------------------------------------------------- |
| `cors`    | server middleware, preflight handling              |
| `openapi` | route docs generation + docs endpoint              |
| `auth`    | providers, middleware, context extension, policies |
| `mcp`     | MCP controller mount                               |
| `panel`   | panel controller mount + generated pages           |
| `jobs`    | queue engine + worker commands                     |

## 7. What this design rejects

- A plugin being able to monkey-patch the context or the request pipeline.
- Decorator registration.
- Implicit global middleware not visible in the route manifest.
- Plugins that must be installed in a specific order without declaring it.
- Sandboxing: plugins are trusted first-party code in v1.

## 8. Open questions

- **Q-P1.** Should plugins be packages (`@kwivajs/plugin-auth`) or internal units? Recommend internal for first-party, package for third-party.
- **Q-P2.** Is `requires` by name or by plugin identity? Recommend identity (typed), with capability names only for cross-package edges.
- **Q-P3.** Do we need third-party plugins at v1? Recommend no: define the contract, ship first-party only.
