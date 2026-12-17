# Trade-offs

> What this architecture deliberately gives up, and what it gains.

| #   | Trade-off                                | Gained                                     | Given up                                     | Reversible?                             |
| --- | ---------------------------------------- | ------------------------------------------ | -------------------------------------------- | --------------------------------------- |
| T1  | Bun-only                                 | Native speed, one toolchain, simple code   | Node/Deno deployment, Hono-style portability | Hard (core is Fetch-native, so partial) |
| T2  | Postgres-only                            | One grammar, FTS, transactions, migrations | SQLite/MySQL users                           | Yes (new grammar)                       |
| T3  | No decorators/reflection                 | Inference, boot speed, clarity             | NestJS-style brevity at very large scale     | Yes (additive API)                      |
| T4  | Explicit providers                       | Testability, typed errors                  | More boilerplate than `@Injectable()`        | Yes                                     |
| T5  | Pre-pass middleware                      | Predictable order                          | Onion post-processing                        | Yes (add a phase)                       |
| T6  | Own HTTP dispatch                        | Performance, precedence, one pipeline      | Elysia's ecosystem and features              | Yes (engine behind a seam)              |
| T7  | Keep 18 packages                         | Less fragmentation                         | `core` is large; no granular installs        | Yes (split later)                       |
| T8  | Runtime discovery                        | Zero config for the common case            | Startup cost vs generated manifest           | Yes (generate later)                    |
| T9  | Standard Schema                          | Interoperability                           | No bespoke optimized validator               | Yes                                     |
| T10 | Kysely stays                             | Explicit SQL, one compiler                 | No hand-tuned SQL layer                      | Hard (engine swap)                      |
| T11 | Defer workflows/products                 | Credible v1                                | Feature completeness                         | Yes                                     |
| T12 | No backward compatibility pre-1.0        | Better APIs now                            | Churn for early adopters                     | No (time)                               |
| T13 | Independent package versions             | Precise releases                           | Version matrix complexity                    | Yes                                     |
| T14 | Active-record-ish instances on a builder | Eloquent ergonomics                        | Purity of separation                         | Yes                                     |

## Trade-offs we explicitly reject

- Rejecting TypeScript inference to imitate a decorator framework.
- Rejecting Bun-native APIs to look portable.
- Keeping a second HTTP pipeline to avoid reimplementing parsing.
- Shipping half-built relations to claim feature parity.
- Keeping process globals because tests reset them.

## How trade-offs are revisited

Each trade-off has a trigger in `09-v1-readiness/deferred-features.md` or an
open question in `open-questions.md`. A trade-off is only reversed with evidence
(a user need or a measurement), not preference.
