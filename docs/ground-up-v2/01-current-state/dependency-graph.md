# Dependency graph

> Verified 2026-12-15 from `packages/*/package.json`. Only internal `@kwivajs/*`
> runtime dependencies are graphed; peers and dev dependencies are excluded.

## 1. Edges

| From           | To                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------- |
| `auth`         | core, data, http                                                                                |
| `cli`          | auth, client, core, data, events, http, jobs, mail, mcp, panel, storage, testing, ui, workflows |
| `client`       | core                                                                                            |
| `core`         | —                                                                                               |
| `data`         | core, events                                                                                    |
| `events`       | core                                                                                            |
| `http`         | core, data, events                                                                              |
| `jobs`         | core                                                                                            |
| `jobs-pg-boss` | jobs                                                                                            |
| `mail`         | core                                                                                            |
| `mail-resend`  | mail                                                                                            |
| `mcp`          | auth, core, data, http                                                                          |
| `panel`        | client, core, data, http, jobs, ui, ui-kit                                                      |
| `storage`      | core                                                                                            |
| `testing`      | auth, client, core, data, events, http, jobs, mail, mcp, panel, storage, ui, workflows          |
| `ui`           | core, http                                                                                      |
| `ui-kit`       | —                                                                                               |
| `workflows`    | core                                                                                            |

## 2. Acyclicity (Verified by construction)

A valid topological order exists:

```
core → events → data → http → jobs → mail → storage → workflows → ui-kit
     → client → auth → mcp → ui → panel → jobs-pg-boss → mail-resend
     → testing → cli
```

Every edge in §1 points from an earlier package to a later one (or to `core`,
which is first). This is a manual proof; `test/functionality/graph.test.ts` is the
automated gate.

## 3. Fan-in / fan-out

| Package      | Fan-out (internal deps) | Fan-in (internal dependents) |
| ------------ | ----------------------: | ---------------------------: |
| core         |                       0 |                           14 |
| http         |                       3 |                            6 |
| data         |                       2 |                            6 |
| events       |                       1 |                            4 |
| jobs         |                       1 |                            4 |
| auth         |                       3 |                            3 |
| client       |                       1 |                            3 |
| mail         |                       1 |                            3 |
| ui           |                       2 |                            3 |
| mcp          |                       4 |                            2 |
| panel        |                       7 |                            2 |
| storage      |                       1 |                            2 |
| workflows    |                       1 |                            2 |
| testing      |                      13 |                            1 |
| ui-kit       |                       0 |                            1 |
| jobs-pg-boss |                       1 |                            0 |
| mail-resend  |                       1 |                            0 |
| cli          |                      14 |                            0 |

## 4. Engine ownership (the seals)

Each third-party engine is imported by exactly one `@kwivajs/*` package; the rest of
the framework talks to it through that package.

| Engine                                                                                                | Owning package |
| ----------------------------------------------------------------------------------------------------- | -------------- |
| `keyv`, `@keyv/sqlite` (and peer stores)                                                              | `core`         |
| `evlog`                                                                                               | `core`         |
| `@standard-schema/utils`                                                                              | `core`         |
| `valibot`, `@valibot/to-json-schema`                                                                  | `http`         |
| `kysely`, `@electric-sql/pglite`, `pluralize`                                                         | `data`         |
| `croner`                                                                                              | `jobs`         |
| `pg-boss`                                                                                             | `jobs-pg-boss` |
| `nodemailer`, `marked`                                                                                | `mail`         |
| `resend`                                                                                              | `mail-resend`  |
| `better-auth`, `@better-auth/kysely-adapter`                                                          | `auth`         |
| `files-sdk`                                                                                           | `storage`      |
| `openworkflow`, `postgres`                                                                            | `workflows`    |
| `@modelcontextprotocol/server`                                                                        | `mcp`          |
| `@tanstack/react-query`, `@tanstack/query-persist-client-core`                                        | `client`       |
| `devalue`                                                                                             | `ui`           |
| Base UI, dnd-kit, Phosphor, TanStack Table/Virtual, CVA, clsx, cmdk, motion, recharts, tailwind-merge | `ui-kit`       |
| `@clack/prompts`, `change-case`, `cli-table3`, `leven`, `yoctocolors`                                 | `cli`          |

`events`, `panel`, and `testing` have no external runtime dependency: they are pure
composition packages over the engines above.

## 5. Observations (Analysis)

1. The graph is acyclic and `core` is a true root: the architectural rule in
   `AGENTS.md` holds in the manifests.
2. `http` depending on `data` and `events` means the HTTP runtime package is also an
   integration package. If the HTTP engine is to stay lightweight, the greenfield
   design must decide whether those edges move up (into an app/kernel package) or
   stay.
3. `cli` and `testing` together depend on almost every package, so changes to any
   engine ripple into both. They are the natural integration-test surface.
4. `ui-kit` having zero internal dependencies while `panel` depends on seven makes
   the product stack top-heavy: most of the product graph converges on `panel`.
5. Provider adapters (`jobs-pg-boss`, `mail-resend`) have fan-in 0: nothing in the
   framework depends on them, which is exactly right for opt-in engines.
