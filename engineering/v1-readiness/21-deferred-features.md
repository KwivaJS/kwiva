# 21 — Features to defer or reject before v1

**Spec baseline:** [`docs/features/`](../../docs/features/),
[`docs/integrations/`](../../docs/integrations/),
[`docs/phases/00-master-plan.md:112-129`](../../docs/phases/00-master-plan.md),
[`docs/r1-r2-r3.md` §8–9](../../docs/r1-r2-r3.md)

## Categories

- **Essential v1** — current implemented capabilities plus P0/P1 fixes in [19](19-v1-feature-recommendations.md).
- **Important but optional** — P2; can ship as 1.x minors.
- **Post-v1** — P3; requires stable conventions first.
- **Never in core** — rejected by identity.

## Deferred / rejected inventory

| Feature                                                                                   | Decision                                | Why                                                                                         | Reconsider when                                      |
| ----------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Nitro-style deployment presets / multi-runtime portability                                | **Reject in core**                      | Conflicts with Bun-first; lowest-common-denominator overhead                                | Never, unless Bun ceases to be primary target        |
| Decorators + `reflect-metadata` DI                                                        | **Reject**                              | Master prompt principle 6; Kwiva's type/factory model works                                 | Only with a compelling technical justification + ADR |
| NestJS-style module graph with import/export visibility                                   | **Defer (P3)**                          | Current folder + additive arrays suffice; no ecosystem pressure                             | When community plugins need encapsulation            |
| First-party plugin isolation contract                                                     | **Defer (P2/P3)**                       | `AppServer.mount` is internal; no plugin ecosystem yet                                      | When ≥2 first-party plugins exist                    |
| M12 Studio + ui-kit (`@kwiva/panel`, `@kwiva/ui-kit`)                                     | **Defer**                               | `docs/phases/00-master-plan.md:112-129` explicitly defers M12; specs exist, packages do not | After v1 stability                                   |
| Cloud / CMS / AI-builder / Panel feature specs (`docs/features/`, `docs/integrations/`)   | **Defer**                               | Large specs are ADR-numbering reservations, not implementations                             | Post-v1, one domain at a time                        |
| GraphQL core                                                                              | **Reject in core**                      | Not Kwiva's identity; REST + typed client + MCP cover API needs                             | Optional adapter, never core                         |
| Microservice transports (RabbitMQ/Kafka/NATS/gRPC)                                        | **Reject core, optional adapter later** | Jobs/outbox already cover common async work                                                 | Specific demand + ADR                                |
| Second SQL construction system                                                            | **Reject absolutely**                   | AGENTS.md hard rule; Kysely is the compiler                                                 | Never                                                |
| Eloquent-style dynamic magic (`__call`, facades)                                          | **Reject**                              | TypeScript-first; breaks inference                                                          | Never                                                |
| Global mutable application singleton                                                      | **Reject**                              | AGENTS.md hard rule                                                                         | Never                                                |
| New engine without ADR + seal entry                                                       | **Reject process-wise**                 | Hard rule                                                                                   | ADR-gated, post-v1 (R3 track)                        |
| Real durable queue/session/mail drivers promoted to stable                                | **P2**                                  | Adapters at 0.0.1; promote only v1-critical ones with maturity review                       | 1.x minor                                            |
| Multi-value response headers (`Set-Cookie`)                                               | **P2**                                  | Known limitation documented in decision log 12.18                                           | 1.x minor                                            |
| `whereHas` global-scope injection / nested `morphTo` paths                                | **P2/P3**                               | Known ORM limitations intentionally deferred                                                | 1.x minor                                            |
| `kwiva serve/install/upgrade/tinker`, `migrate:fresh/refresh`, `db:wipe`, `queue:restart` | **P3**                                  | `docs/r1-r2-r3.md:797` explicitly defers; large CLI before stable conventions               | Post-v1                                              |
| Fast Refresh, Horizon dashboards, partial reloads, `onOneServer`                          | **P3**                                  | `docs/m4-m5-m6-upgrade.md:476-484` explicitly defers                                        | Post-v1                                              |
| Public performance parity claims                                                          | **Reject until measured**               | Master prompt principle 20                                                                  | After identical-hardware comparative benchmark       |

## What v1 must still include

Everything in the current 19-package surface that is already implemented, plus
the P0 fixes and the P1 DX/API items in [19](19-v1-feature-recommendations.md).
In particular: engine seals, acyclic graph, 23 factories, `defineApp`
discovery, one boot seam, Elysia-backed HTTP, Kysely-backed data, auth/jobs/
events/mail/storage/search/MCP, typed client, SSR pages, and the in-process test
harness.

## Scope discipline rule for v1

> A feature enters v1 only if it (a) is already implemented with tests,
> (b) has a `defineX` + `make:` pairing if app-facing, (c) preserves the engine
> seal and acyclic graph, (d) has documentation discoverable from the docset
> index, and (e) does not add a new engine without an ADR.

Cross-references: [01-framework-identity.md](01-framework-identity.md),
[19-v1-feature-recommendations.md](19-v1-feature-recommendations.md).
