# Deferred features

> Explicitly not in v1. Each has a reason and a trigger to revisit.

| Feature                             | Current state                             | Why deferred                                                    | Revisit trigger                                          |
| ----------------------------------- | ----------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------- |
| `@kwiva/workflows` runtime          | Complete over OpenWorkflow, overlaps jobs | One durable engine is enough; two doubles lifecycle/ops surface | Jobs stable + a real long-running orchestration use case |
| Panel product completeness          | 0.0.1, memory persistence, stubs          | Not framework v1; product-level                                 | A user-facing admin release                              |
| UI-kit polish and tests             | 0.0.1, 2 test files, unused modules       | Presentation layer, no framework blocker                        | When panel or a kit consumer ships                       |
| Single SSR pipeline in `ui`         | Two pipelines exist                       | Only if it risks v1; otherwise M6                               | Immediately if pages ship in v1                          |
| Auto-REST generation                | Security-relevant parser bugs             | Fix properly or remove; not worth blocking v1                   | After ORM stabilizes                                     |
| Morph relations / through           | Declared but incomplete                   | Complexity vs demand                                            | User demand + complete design                            |
| Multi-dialect SQL (SQLite/MySQL)    | Postgres only                             | Second grammar is a large cost                                  | A user with a real need                                  |
| Read replicas                       | Not implemented                           | Operational complexity                                          | Production scale need                                    |
| Worker offloading                   | Not implemented                           | Bun event loop handles most work                                | CPU-bound user reports                                   |
| Third-party plugins                 | No distribution                           | Contract first                                                  | External demand                                          |
| Build-time route manifest           | Startup discovery                         | Fast enough after M1/M2                                         | Startup budget exceeded                                  |
| Redis queue/cache adapters          | pg-boss + keyv redis                      | Postgres covers v1                                              | Deployment requirement                                   |
| HTTP caching helpers (ETag/304)     | Manual                                    | Nice-to-have                                                    | CDN/proxy use case                                       |
| Password reset / email verification | Better Auth plugins exist                 | Depends on mail + scope                                         | P1 auth scope decision                                   |
| Multi-tenant memberships            | Tenant scope exists                       | Identity model decision                                         | SaaS example needs it                                    |
| Metrics/tracing contract            | Logger only                               | Observability is a later layer                                  | Production deployment                                    |
| HTTP/3, Bun new features            | Platform                                  | Not needed                                                      | Bun support                                              |

## Rule

Deferred means **absent from the release**, not half-shipped. A package that is
experimental is marked `experimental` in its manifest and excluded from the v1
compatibility promise.
