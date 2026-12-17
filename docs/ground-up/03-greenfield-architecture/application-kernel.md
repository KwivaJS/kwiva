# Application kernel

> The structured-application core, designed independently of the current
> implementation. Current state: `docs/ground-up/01-current-state/architecture-analysis.md`.

## 1. Responsibilities

The kernel is what makes Kwiva a framework rather than a router:

1. Load and validate configuration.
2. Discover units (or accept explicit ones).
3. Assemble modules and their scopes.
4. Build the provider graph (see `dependency-injection.md`).
5. Create the application context.
6. Run ordered boot phases for plugins and infrastructure.
7. Expose a runtime instance that owns the HTTP server and other resources.
8. Shut everything down in reverse, safely.
9. Provide a test lifecycle with overrides.

It is **not** responsible for request handling, routing, SQL, or validation. Those
are units that attach to it.

## 2. Definition vs instance

```ts
// definition: plain data, import-time safe
const app = defineApp({
  name: "acme",
  modules: [BillingModule, AuthModule],
  config: { server: { port: 3000 } },
});

// instance: runtime, owns resources
const instance = await createApp(app, { env: process.env });
await instance.listen();
await instance.close();
```

Rules:

- `defineApp` does no IO, opens no connection, starts no server.
- `createApp` is async, copies nothing global, and can be called many times in one
  process (tests, multi-tenant workers).
- There is no import-time singleton application. Ambient scopes exist only for the
  duration of a call.
- `instance.close()` is idempotent and always attempts every disposer.

## 3. Configuration

- Sections are typed, plain records: `server`, `database`, `auth`, `cache`, `kv`,
  `storage`, `search`, `mail`, `events`, `jobs`, `mcp`, `panel`, `modules`.
- Each section has a schema (Standard Schema) validated at boot; failures are
  aggregated, not first-error.
- Secrets are referenced by env var name in config and resolved at boot
  (`DB_URL`, not the URL literal). Validation checks the reference exists.
- Env overrides are explicit and typed, not a recursive magic walk.
- Module config is namespaced (`modules.billing.*`) and validated by the module.
- `config()` ambient access is allowed only during request/boot scopes; the kernel
  also passes config explicitly.

## 4. Units and discovery

- A unit is a definition record produced by `defineX`.
- Discovery scans default folders once at boot; explicit additive registration on
  `defineApp` is merged.
- Each unit kind has an owning package and an `accept` predicate; a file export is
  not a unit just because it is an object.
- Discovery results are deterministic (sorted paths) and reported in a manifest.
- Modules mirror the tree; a module scope owns its units and config.

## 5. Modules

```ts
export const BillingModule = defineModule("billing", {
  imports: [DatabaseModule],
  providers: [InvoiceService, StripeGateway],
  exports: [InvoiceService],
  routes: [billingController],
  config: (c) => ({ currency: c.string().default("usd") }),
});
```

Semantics:

- `imports`: modules whose _exports_ are visible.
- `providers`: available inside this module (and exported ones outside).
- `exports`: the only things importers may resolve.
- A module is a visibility boundary, not just a folder.
- Global modules (`@Global()`) do not exist; shared infrastructure is imported.
- Circular module imports are a boot error with the cycle printed.

## 6. Boot phases

Ordered, named, and observable:

| #   | Phase                              | Who             | Failure behavior                    |
| --- | ---------------------------------- | --------------- | ----------------------------------- |
| 0   | Load config                        | Kernel          | abort                               |
| 1   | Validate config                    | Kernel          | abort with all issues               |
| 2   | Discover units                     | Kernel          | abort                               |
| 3   | Register providers                 | Kernel          | abort                               |
| 4   | Resolve provider graph             | Kernel          | abort with cycle/missing dependency |
| 5   | Instantiate singletons             | Kernel          | abort; dispose what was created     |
| 6   | Module `onRegister`                | Modules         | abort; dispose                      |
| 7   | Plugin `onBoot`                    | Plugins         | abort; dispose                      |
| 8   | Infrastructure connect (DB, cache) | Units           | abort; dispose                      |
| 9   | Route compile                      | HTTP            | abort; dispose                      |
| 10  | `onReady`                          | Modules/plugins | abort; dispose                      |
| 11  | Listen                             | HTTP            | abort; dispose                      |
| 12  | `onShutdown`                       | Plugins/modules | continue after logging              |
| 13  | Close server                       | HTTP            | continue                            |
| 14  | Dispose providers reverse order    | Kernel          | continue, aggregate errors          |

Every phase that acquires a resource registers its disposer immediately.

## 7. Context

`AppContext` is a typed record:

```ts
interface AppContext {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly services: ServiceRegistry; // typed, see DI
  readonly state: AppState; // plugin-contributed typed fields
  readonly db?: DatabaseHandle;
  readonly cache?: CacheHandle;
}
```

It carries infrastructure handles, not "everything". Request-specific data lives
on the request context. Extension fields are typed via declaration merging on a
single `AppState` interface, never an index signature.

## 8. Multi-instance isolation

Every mutable runtime object is owned by the instance: config, provider graph,
service instances, database handle, cache/kv stores, router, server.

Process-wide singletons are only allowed for immutable things (error status table,
route metadata). Anything mutable is passed down. This directly fixes the current
process-wide cache/KV/rate-limit singletons.

## 9. Testing lifecycle

```ts
const app = await createTestApp(AppModule, {
  providers: [{ provide: Mailer, useValue: fakeMailer }],
});
const res = await app.request("GET", "/posts");
```

- No port required.
- Overrides by token/type, not string names.
- `app.close()` runs the same shutdown path; tests assert no leaked resources.

## 10. What the kernel must not contain

- HTTP routing or request parsing.
- SQL or model logic.
- Auth or session logic.
- Job scheduling.
- UI rendering.
- CLI command parsing.

These are units or plugins. The kernel knows their _seams_ (types), never their
engines.

## 11. Open questions

- **Q-K1.** Is the kernel one package (`@kwivajs/core`) or two (`core` contracts +
  `app` runtime)? The current answer is one; the greenfield answer is discussed in
  `07-greenfield-blueprint/package-architecture.md`.
- **Q-K2.** Should discovery be runtime (startup scan) or build-time (generated
  manifest)? Both are supported by evidence; v1 favors startup scan with a
  generated option later.
- **Q-K3.** Are modules optional for small apps? Yes: a single-module app is just
  the root module.
