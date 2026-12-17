# 25 — Architectural decision ledger (adopt / adapt / reject)

This is the consolidated "which ideas become Kwiva" ledger. It complements,
does not amend, the accepted ADRs in [`docs/framework/adr/`](../../docs/framework/adr/).
Any change to an accepted ADR still requires a formal ADR amendment.

## Adopt (already aligned, keep)

| Idea                                                           | Source                                        | Kwiva evidence                                                      |
| -------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------- |
| Convention over configuration, predictable folders             | Laravel, AdonisJS                             | `defineApp` discovery, `src/app/**`, `make:*` generators            |
| Expressive `defineX` factories plus generators                 | Kwiva own ADR-0009                            | 23 gated factories, 19 generator kinds + `make:crud`                |
| Sealed engines, no unwrapped engine types at public boundaries | Kwiva own ADR-0001–0004, 0010–0012, 0018–0022 | `engine-imports.test.ts`, `dialect/kysely.ts` internal funnel       |
| Frozen additive model IR                                       | Kwiva own                                     | `IR_VERSION`, additive-only rule in AGENTS.md                       |
| One SQL compiler (Kysely)                                      | Kwiva own ADR-0010                            | `data/src/query/grammars/pg.ts`, no second SQL system               |
| One boot seam for dev/test/prod                                | Kwiva own ADR-0024                            | `bootAppFromRoot`, `config-sections.ts`                             |
| Single error contract                                          | Laravel/NestJS-inspired                       | `KwivaError` + `toErrorResponse` on all paths                       |
| Standard Schema as validation boundary                         | Elysia's bring-your-own-validator             | `core/src/standard-schema.ts`, `pipeline/input.ts`                  |
| Typed client / end-to-end inference                            | Elysia Eden, Hono RPC                         | `@kwivajs/client`, generated route tree                             |
| In-process tests without ports                                 | Laravel/NestJS testing seams                  | `withApp`, `createTestClient`                                       |
| Bun-native primitives                                          | Runtime choice                                | `Bun.serve` via Elysia, `Bun.file` streams, `Bun.build`, `Bun.Glob` |

## Adapt (valuable, must be translated)

| Reference idea                                           | Kwiva translation                                                                                                              | Recommendation |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| Laravel service container semantics                      | Explicit boot singletons + `loadService` + per-request resolvers; **no** reflection                                            | R-08           |
| Laravel Artisan / AdonisJS Ace                           | Single `kwiva` CLI; fix packaging and scaffold before adding commands                                                          | R-02, R-10     |
| NestJS execution-context phases                          | Already present as middleware → binding → authorize → hooks → resolvers → handler; make it a published contract and precompute | R-06, R-08     |
| NestJS injection scopes                                  | Request-scoped values are `resolve` pairs; document that as Kwiva's scope model, do not add a container                        | R-08           |
| Hono prebuilt router / lean context                      | Router already Elysia; reduce ctx allocations and precompute route metadata                                                    | R-06, R-07     |
| Elysia schema as single source of truth                  | Keep Kwiva as validation authority but precompute schema metadata at boot; evaluate AOT in a separate ADR                      | R-06, H-6      |
| AdonisJS Lucid conventions                               | Keep `defineModel`, Kysely compiler, explicit init; freeze v1 scope                                                            | R-03, R-12     |
| Nitro explicit runtime config and deployment targets     | Bun-first deployment guide, no preset system                                                                                   | R-13           |
| Nitro "explicit over implicit" (v3 removed auto-imports) | Add browser-import gate, baseline flags, CLI tarball test                                                                      | R-05           |

## Reject (deliberately not Kwiva)

| Rejected idea                              | Reason                                                                       | Reference           |
| ------------------------------------------ | ---------------------------------------------------------------------------- | ------------------- |
| Decorators + `reflect-metadata`            | Master prompt principle 6; factories and types already deliver the structure | NestJS              |
| Full module import/export visibility graph | Folder + additive arrays suffice; no ecosystem need at v1                    | NestJS              |
| Multi-runtime portability layer            | Bun-first identity; would compromise the primary runtime                     | Hono, Elysia, Nitro |
| Deployment preset system                   | Same as above; docs instead                                                  | Nitro               |
| Eloquent dynamic magic / facades           | Type inference is a first-class goal                                         | Laravel             |
| Second SQL construction system             | Hard rule; Kysely is the compiler                                            | —                   |
| Feature-count parity / M12 expansion       | Focused stable v1 beats broad incomplete framework                           | all                 |
| GraphQL core, microservice transports      | Optional adapters at most, never core                                        | NestJS              |
| Global mutable app/DB singleton            | R-03 replaces it even though it already exists                               | —                   |

## Decision precedence

1. AGENTS.md hard rules (engine seal, acyclic graph, `defineX`, frozen IR).
2. Accepted ADRs in `docs/framework/adr/`.
3. This ledger's v1 recommendations ([19](19-v1-feature-recommendations.md)).
4. Reference-framework practice — used as inspiration only, never as a mandate.

## Open decisions requiring an ADR before v1

| Decision                                | Why an ADR                                            | Owner doc                        |
| --------------------------------------- | ----------------------------------------------------- | -------------------------------- |
| Elysia stable upgrade (R-01)            | Engine version change affects sealed engine behavior  | `04-stack-decision.md` amendment |
| Database ownership model (R-03)         | Changes a cross-package contract (`AppContext`)       | New ADR                          |
| Shutdown coordinator ownership (R-04)   | Cross-package lifecycle contract                      | New ADR or amendment to ADR-0024 |
| Query type widening (B-1)               | Public type change                                    | Documented breaking-change note  |
| Whether to hand schemas to Elysia (H-6) | Changes validation authority — a core identity choice | New ADR, post-v1 experiment      |

## Cross-references

- [01-framework-identity.md](01-framework-identity.md)
- [02-competitive-analysis.md](02-competitive-analysis.md)
- [20-breaking-api-recommendations.md](20-breaking-api-recommendations.md)
- [21-deferred-features.md](21-deferred-features.md)
