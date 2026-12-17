# Open questions

> Decisions that cannot be made from the available evidence. Each lists why it
> matters, the current leaning, and how to resolve it.

| ID  | Question                                                     | Why it matters                                    | Leaning                                             | Resolve by                |
| --- | ------------------------------------------------------------ | ------------------------------------------------- | --------------------------------------------------- | ------------------------- |
| Q1  | Was `@kwivajs/*@1.0.0` ever published to npm?                | Determines 1.0.0 vs 2.0.0 and the migration story | Unknown                                             | Check the registry / user |
| Q2  | Is the UI/page layer part of v1?                             | Changes v1 scope by an entire subsystem           | API-first leaning; UI deferred unless already solid | Product decision          |
| Q3  | Is the panel a v1 deliverable?                               | 0.0.1 with memory persistence                     | Defer                                               | Product decision          |
| Q4  | Should workflows ship in v1?                                 | Two durable engines                               | Defer/experimental                                  | Usage evidence            |
| Q5  | Kernel in `core` or a new `app` package?                     | Package granularity                               | Keep in core                                        | Startup profiling         |
| Q6  | Is one composite ALS actually faster?                        | Runtime design                                    | Assume nothing                                      | Micro-benchmark           |
| Q7  | Class context vs plain object with shared methods?           | Ergonomics vs speed                               | Plain object                                        | Micro-benchmark           |
| Q8  | Optional route params in v1?                                 | Router complexity                                 | Defer                                               | Router tests              |
| Q9  | Host/subdomain routing?                                      | Multi-tenant apps                                 | Defer                                               | User demand               |
| Q10 | Runtime discovery or build-time manifest?                    | Startup time                                      | Runtime for v1, generate later                      | Startup budget            |
| Q11 | Output validation in production?                             | Safety vs cost                                    | Off by default                                      | Budget + user feedback    |
| Q12 | Keep auto-REST after fixing the parser, or remove it?        | Scope vs convenience                              | Remove if not correct by M4                         | Parser test suite         |
| Q13 | 404 or 403 for unauthorized resources?                       | Information disclosure                            | Per-route option, default 403                       | Security review           |
| Q14 | Global users + memberships, or per-tenant users?             | Auth/data model                                   | Global users + memberships                          | SaaS example              |
| Q15 | Should after-hooks be able to replace the response?          | Middleware semantics                              | Observe-only                                        | User feedback             |
| Q16 | Third-party plugins in v1?                                   | Ecosystem                                         | No                                                  | Demand                    |
| Q17 | Coverage threshold: per package or repo?                     | Quality gate                                      | Per package, ratcheted                              | First measurement         |
| Q18 | Does `@kwivajs/http` keep any dependency on `data`/`events`? | Package graph                                     | No (move integrations)                              | M1 design                 |
| Q19 | Should the router be generated at build time?                | Startup                                           | No for v1                                           | Startup profiling         |
| Q20 | Is `@keyv/sqlite` the right file driver, or `bun:sqlite`?    | Bun-native principle                              | Evaluate both                                       | Benchmark/portability     |

## How questions are closed

Each question gets an owner and a decision record (an entry in
`architectural-decisions.md` or a line in the relevant design doc) once the
evidence exists. Until then, no implementation may depend on one of the
"unknown" answers without marking it as an assumption.
