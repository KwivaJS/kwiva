# Application API

> `defineApp`, `createApp`, `AppInstance`, configuration.

## 1. Definition

```ts
import { defineApp } from "@kwivajs/core";
import { ContentModule } from "./modules/content/module.ts";

export default defineApp({
  name: "blog",
  modules: [ContentModule],
  providers: [], // additive, outside the app tree
  plugins: [openapiPlugin({ path: "/docs" })],
  state: { version: "1.0.0" }, // typed via AppState augmentation
});
```

`defineApp` returns an `AppDefinition` record. It performs no IO and has no
side effects.

Typed units: `modules: ModuleDefinition[]`, `controllers: ControllerDefinition[]`,
`models: ModelDefinition[]`, etc. The current `object` seams
(`core/src/app/define-app.ts:18-44`) are replaced by the owning packages' types
through a type-only registry, so passing a config object as a controller is a
compile error.

## 2. Instance

```ts
import { createApp } from "@kwivajs/core";

const app = await createApp(defineApp({ name: "blog" }), {
  env: process.env,
  root: import.meta.dir,
});

await app.listen(3000);
// ...
await app.close();
```

```ts
interface AppInstance {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly services: ServiceRegistry;
  readonly state: AppState;
  readonly http?: HttpServer; // present after listen or when created
  request(input: Request | string, init?: RequestInit): Promise<Response>;
  boot(): Promise<this>;
  listen(port?: number): Promise<this>;
  close(): Promise<void>;
}
```

Properties:

- `request()` works without a socket (tests, SSR, jobs).
- `boot()` is idempotent and runs the lifecycle phases
  (`03-greenfield-architecture/lifecycle-design.md`).
- `listen()` boots if needed and starts the HTTP server.
- `close()` is idempotent and always disposes.
- `createApp` can be called many times per process with different config.

## 3. Configuration

```ts
// src/config/database.ts
import { defineConfig } from "@kwivajs/core";
import * as v from "valibot";

export default defineConfig({
  driver: v.picklist(["pglite", "postgres"]),
  url: v.optional(v.string()),
  pool: v.optional(v.object({ max: v.number() })),
});
```

Rules:

- One file per section; the file name is the key.
- The default export is validated at boot with Standard Schema.
- Env values are referenced by variable **name** (`url: env("DATABASE_URL")`) and resolved at boot; a missing variable is a config error naming it.
- Env overrides are explicit (`DATABASE_POOL_MAX`), not a recursive magic walk.
- Module config is namespaced (`modules.billing.*`) and validated by the module.
- All validation errors are reported together.

## 4. Ambient access

`config()` and `request()` are available only inside a runtime scope
(request/boot). Outside a scope they throw a clear error. They are conveniences,
not the primary API: the kernel passes config explicitly where possible.

## 5. Minimal example

```ts
// bootstrap/app.ts
import { defineApp } from "@kwivajs/core";
export default defineApp({ name: "api" });
```

```ts
// src/app/http/controllers/health.ts
import { defineController } from "@kwivajs/http";
export const HealthController = defineController({
  routes: (api) => {
    api.get("/health", {
      name: "health",
      handler: (ctx) => ctx.json({ ok: true }),
    });
  },
});
```

## 6. Structured example

```ts
export default defineApp({
  name: "shop",
  modules: [CatalogModule, OrdersModule, AuthModule],
  plugins: [openapiPlugin()],
});
```

## 7. Evaluation

| Criterion        | Assessment                                         |
| ---------------- | -------------------------------------------------- |
| Boilerplate      | 1-3 lines for the common case                      |
| Naming           | `defineApp` consistent with the factory rule       |
| Argument shape   | one options object                                 |
| Inference        | config and units typed from the definitions        |
| Discoverability  | `defineApp` is the only entry                      |
| Runtime overhead | zero per request                                   |
| Debuggability    | definition is inspectable; `kwiva about` prints it |
| Extensibility    | modules, providers, plugins                        |
