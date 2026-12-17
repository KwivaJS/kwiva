# Dependency injection in Kwiva

Kwiva has no service container to configure. It has two explicit injection
scopes: **boot singletons** and **per-request resolvers** (ADR-0138). Both are
typed, and neither uses reflection, decorators, or metadata.

## Boot singletons

A service is a `defineService()` factory whose const name becomes its identity
(it must end with `Service`). The kernel discovers factories from
`src/app/services/`, binds each factory to its const name, and instantiates it
**once** with the app context:

```ts
// src/app/services/mailer-service.ts
import { defineService } from "@kwivajs/core";

export const MailerService = defineService(({ context }) => ({
  async send(to: string, body: string) {
    context.logger.info("mail.send", { to });
    // ...
  },
}));
```

Methods close over the app context, so `context.services` and
`context.config` are available at call time. From an HTTP handler, service a
through `loadService()` — it resolves the typed API from the ambient app
context or an explicit source:

```ts
import { loadService } from "@kwivajs/core";
import { defineController } from "@kwivajs/http";
import { MailerService } from "../../services/mailer-service";

export const ContactController = defineController({
  routes: (api) => {
    api.post("/contact", (ctx) => {
      loadService(MailerService, ctx).send(ctx.input.body.to, "Hello");
      return { ok: true };
    });
  },
});
```

`ServicesOf<F>` infers a bag of service APIs from a bag of factories, so
`context.services` keeps its types without a registration file.

### Overriding a boot singleton

Overrides are explicit and name-keyed. At the composition root, pass a
factory under the same name:

```ts
const kernel = await createKernel({
  app,
  root,
  services: { MailerService: FakeMailerService },
});
```

The option factory replaces the discovered one and is bound to the override
name. `bootAppFromRoot({ services })` and `withApp({ services })` fill the
**instance** bag after instantiation — use them to inject a test double
without changing the boot graph:

```ts
await withApp(
  async (ctx) => {
    /* ... */
  },
  { services: { MailerService: fakeMailer } }
);
```

A misspelled name is a type error under strict TypeScript; overrides never
silently create an unregistered service.

## Per-request resolvers

Declare named resolver pairs on `defineApp` (or pass `resolve` to
`createKernel` / `bootAppFromRoot` / `withApp`). Each resolver produces one
value installed on the request context as `ctx.<name>`:

```ts
export const app = defineApp({
  name: "kwiva-app",
  resolve: [
    ["currentUser", (ctx) => ctx.session?.user ?? null],
    ["requestId", () => crypto.randomUUID()],
  ],
});
```

Order is fixed: middleware → model bindings → authorization → permission
check → route hooks → resolvers → handler. Resolvers run inside the auth scope
established by middleware, so they can read `ctx.user`, `ctx.session`, and
bound models. HTTP and WebSocket upgrades share the same resolver pass.

Because resolvers run per request, they are the place for request-scoped work.
Anything expensive or shared belongs in a boot singleton.

## What is deliberately absent

- **No constructor injection or auto-wiring.** A factory receives the app
  context; nothing inspects its parameters.
- **No reflective container, decorator registration, or metadata.**
  Provider adapters are selected by `src/config/*.ts` sections, not injected.
- **No construction-time service cycles.** If a service needs another service,
  call `loadService(OtherService)` at call time (or read
  `context.services.Other`) — after the kernel has instantiated both.
- **No `ctx.services` on the request context.** Services live on the app
  context (`ctx.context.services` from a request; `ctx.ctx` from a
  `defineListener` handler, where it is optional). This was a documented
  misconception found during benchmarking; the spelling is fixed by ADR-0138.

An app that wants full container semantics can install one in its composition
root and expose it as a service. Kwiva neither wraps nor seals that container.

## Tests that pin the contract

- `packages/core/src/app/kernel.test.ts` — a named factory override replaces
  the discovered service at boot.
- `packages/http/src/pipeline/lifecycle.test.ts` — resolvers populate the
  request context before the handler.
- `packages/testing/src/boot/boot-app-root.test.ts` — `resolve` passed to the
  shared boot seam reaches the kernel app context.

Cross-references: [ADR-0138](adr/ADR-0138-dependency-injection-model.md),
[03-architecture-overview.md](03-architecture-overview.md),
[07-feature-catalog.md](07-feature-catalog.md#defineservice),
[11-server.md](11-server.md).
