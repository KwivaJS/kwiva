# Module system

> Greenfield design. Current state: modules are folder-scoped registrations without
> visibility enforcement (`01-current-state/architecture-analysis.md` §3).

## 1. What a module is for

A module is a **boundary of ownership and visibility**, not a folder and not a
decorator. It answers three questions:

1. What does this feature provide?
2. What is it allowed to use?
3. What does it expose to the rest of the application?

A module that does not answer (2) and (3) is just a namespace.

## 2. Definition

```ts
export const BillingModule = defineModule("billing", {
  imports: [DatabaseModule, EventsModule],
  providers: [InvoiceService, StripeGateway, InvoicePolicy],
  exports: [InvoiceService],
  controllers: [InvoiceController],
  routes: [webhookRoutes],
  config: defineConfig({
    currency: v.optional(v.string(), "usd"),
  }),
  onRegister(app) {},
  onReady(app) {},
});
```

Rules:

- `imports`: modules whose **exports** become resolvable here.
- `providers`: visible only inside this module unless exported.
- `exports`: the module's public contract. Everything else is private.
- `controllers`/`routes`: units owned by the module.
- `config`: a typed section validated at boot, namespaced as `modules.billing.*`.
- Hooks: `onRegister` (bindings), `onReady` (after infrastructure), `onShutdown`.

No `@Global()`: shared infrastructure is imported explicitly. If a module is
needed everywhere, the root module imports it and re-exports what it wants.

## 3. Encapsulation is enforced

The provider graph records module ownership. Resolving a non-exported provider
from another module is a boot error:

```
Cannot resolve InvoiceService in BillingController:
  InvoiceService is provided by BillingModule but not exported.
```

This is the difference between a real module system and directory conventions.

## 4. Discovery vs declaration

Two modes coexist:

- **Convention**: `src/modules/<scope>/module.ts` plus mirrored unit folders are
  discovered automatically. This covers the common case with no registration.
- **Explicit**: `defineModule` in `defineApp({ modules: [...] })` for modules
  shipped from other packages or outside the app tree.

The root module is implicit: the app itself. Global units (`src/app/*`) belong to
it.

## 5. Initialization

At boot:

1. Discover modules (folders + explicit).
2. Build the module graph from `imports`; detect cycles with the full path.
3. Validate module config sections.
4. Register providers with module ownership.
5. Resolve the provider graph (visibility enforced).
6. Instantiate eagerly demanded providers.
7. Run `onRegister` in dependency order (imports first).
8. Connect infrastructure.
9. Compile routes.
10. Run `onReady`.

Shutdown runs `onShutdown` in reverse order, then disposes providers.

## 6. Modules and the two altitudes

A lightweight HTTP app has no modules: it is a single root with direct routes.
A structured app adds modules. A module never introduces a second request
pipeline; its controllers compile into ordinary route handlers at boot.

## 7. Testing

```ts
const app = await createTestApp(BillingModule, {
  replace: [{ token: StripeGateway, with: fakeGateway }],
  imports: [TestingDatabaseModule],
});
```

A module can be tested in isolation with its real imports or with overrides.
Overrides are typed by token.

## 8. What this design rejects

- Decorator-based module metadata (`@Module({...})`).
- Global modules.
- Dynamic modules returning modified metadata at import time; use factory
  functions (`defineModule` can be called with options).
- Modules as mere folders.
- Runtime module resolution per request.

## 9. Open questions

- **Q-MOD1.** Can a module export a module (re-export transitively)? Nest allows `exports: [OtherModule]`. Recommend yes, explicit only.
- **Q-MOD2.** Do modules own middleware, or are middleware server-level/route-level? Recommend route/controller-level with named groups; server middleware is a plugin concern.
- **Q-MOD3.** Is `defineModule("name", ...)` needed, or is const identity enough? Name matters for config namespace and errors; keep it explicit.
