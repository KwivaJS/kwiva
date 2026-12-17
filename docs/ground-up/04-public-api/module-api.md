# Module API

> `defineModule` and the visibility rules.

## 1. Definition

```ts
import { defineModule } from "@kwivajs/core";
import { DatabaseModule } from "../database/module.ts";

export const BillingModule = defineModule("billing", {
  imports: [DatabaseModule],
  providers: [InvoiceService, StripeGateway],
  exports: [InvoiceService],
  controllers: [InvoiceController],
  routes: [webhookRoutes],
  config: {
    currency: v.optional(v.string(), "usd"),
  },
  onRegister(app) {},
  onReady(app) {},
});
```

## 2. Fields

| Field                                   | Meaning                                                 |
| --------------------------------------- | ------------------------------------------------------- |
| `name` (first arg)                      | config namespace + error identity                       |
| `imports`                               | modules whose exports are visible                       |
| `providers`                             | private by default                                      |
| `exports`                               | the public contract (providers and imported modules)    |
| `controllers` / `routes`                | HTTP units owned by the module                          |
| `config`                                | typed section, validated at boot under `modules.<name>` |
| `onRegister` / `onReady` / `onShutdown` | lifecycle hooks                                         |

## 3. Visibility

```ts
// BillingController can resolve InvoiceService (exported)
// CatalogController cannot resolve StripeGateway (not exported)
```

Resolution errors name the module, the provider, and the importer.

## 4. Discovery

- Conventional: `src/modules/billing/module.ts` + mirrored folders
  (`models/`, `services/`, `http/controllers/`, `jobs/`, …).
- Explicit: `defineApp({ modules: [BillingModule] })` for out-of-tree modules.

The root module is the app; global units live in `src/app/*`.

## 5. Module config

```ts
// resolved as modules.billing.currency
const currency = config().modules.billing.currency;
```

Validated by the module's schema at boot, namespaced, env override
`MODULES_BILLING_CURRENCY`.

## 6. Testing

```ts
const app = await createTestApp(BillingModule, {
  imports: [TestingDatabaseModule],
  replace: [{ token: StripeGateway, with: fakeGateway }],
});
```

## 7. Rules

- A module exports only what other modules need.
- No global modules.
- No decorators.
- Imports form a DAG; a cycle is a boot error with the full path.
- Modules never own the request pipeline.

## 8. Evaluation

| Criterion     | Assessment                                           |
| ------------- | ---------------------------------------------------- |
| Boilerplate   | zero for conventional folders; one call for explicit |
| Encapsulation | enforced by resolution                               |
| Composition   | imports/exports                                      |
| Inference     | providers typed through exports                      |
| Runtime       | module work is boot-only                             |
