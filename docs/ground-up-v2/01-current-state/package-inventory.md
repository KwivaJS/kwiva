# Package inventory

> Verified 2026-12-15 from each `packages/*/package.json` and the source tree.
> Scale figures (files/lines/tests) are in `repository-map.md` §4.

## 1. Classification

The 18 packages fall into five layers. The classification is **Analysis**, based
on responsibility and dependency direction, not on the current folder names.

| Layer           | Packages                                                                        | Why                                                                                                  |
| --------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Foundation      | `core`                                                                          | Defines the app/context/config/logger/error primitives and the model IR. Zero internal dependencies. |
| Runtime engines | `http`, `data`, `events`, `jobs`, `mail`, `storage`, `workflows`, `auth`, `mcp` | Each owns a runtime engine and seals its third-party engine(s).                                      |
| Engine adapters | `jobs-pg-boss`, `mail-resend`                                                   | Opt-in implementations of a parent engine's port.                                                    |
| Products        | `client`, `ui`, `ui-kit`, `panel`                                               | Developer/end-user surfaces above the engines.                                                       |
| Tooling         | `cli`, `testing`                                                                | Integrate the whole framework: the CLI drives it, the test harness boots it.                         |

## 2. Identity, dependencies, peers

| Package        | Ver.  | Internal `@kwiva/*` deps                                                                        | External runtime deps                                                                                                                                                                           | Peer deps                                                                    |
| -------------- | ----- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `core`         | 1.0.0 | —                                                                                               | `keyv`, `@keyv/sqlite`, `evlog`, `@standard-schema/utils`                                                                                                                                       | `@keyv/postgres`, `@keyv/redis`                                              |
| `http`         | 1.0.0 | core, data, events                                                                              | `valibot`, `@valibot/to-json-schema`                                                                                                                                                            | `@scalar/api-reference`                                                      |
| `data`         | 1.0.0 | core, events                                                                                    | `kysely`, `@electric-sql/pglite`, `pluralize`                                                                                                                                                   | —                                                                            |
| `events`       | 1.0.0 | core                                                                                            | —                                                                                                                                                                                               | —                                                                            |
| `jobs`         | 1.0.0 | core                                                                                            | `croner`                                                                                                                                                                                        | —                                                                            |
| `jobs-pg-boss` | 0.1.0 | jobs                                                                                            | `pg-boss`                                                                                                                                                                                       | —                                                                            |
| `mail`         | 1.0.0 | core                                                                                            | `nodemailer`, `marked`                                                                                                                                                                          | —                                                                            |
| `mail-resend`  | 0.1.0 | mail                                                                                            | `resend`                                                                                                                                                                                        | —                                                                            |
| `auth`         | 1.0.0 | core, data, http                                                                                | `better-auth`, `@better-auth/kysely-adapter`                                                                                                                                                    | `react`, `react-dom`                                                         |
| `storage`      | 1.0.0 | core                                                                                            | `files-sdk`                                                                                                                                                                                     | `@aws-sdk/*`, `@azure/storage-blob`, `@google-cloud/storage`, `@vercel/blob` |
| `workflows`    | 1.0.0 | core                                                                                            | `openworkflow`, `postgres`                                                                                                                                                                      | —                                                                            |
| `mcp`          | 1.0.0 | auth, core, data, http                                                                          | `@modelcontextprotocol/server`                                                                                                                                                                  | —                                                                            |
| `client`       | 1.0.0 | core                                                                                            | `@tanstack/react-query`, `@tanstack/query-persist-client-core`                                                                                                                                  | `react`, `react-dom`                                                         |
| `ui`           | 1.0.0 | core, http                                                                                      | `devalue`                                                                                                                                                                                       | `react`, `react-dom`                                                         |
| `ui-kit`       | 0.0.1 | —                                                                                               | `@base-ui/react`, `@dnd-kit/*`, `@phosphor-icons/react`, `@tanstack/react-table`, `@tanstack/react-virtual`, `class-variance-authority`, `clsx`, `cmdk`, `motion`, `recharts`, `tailwind-merge` | `react`, `react-dom`                                                         |
| `panel`        | 0.0.1 | client, core, data, http, jobs, ui, ui-kit                                                      | —                                                                                                                                                                                               | `react`                                                                      |
| `testing`      | 1.0.0 | auth, client, core, data, events, http, jobs, mail, mcp, panel, storage, ui, workflows          | —                                                                                                                                                                                               | —                                                                            |
| `cli`          | 1.0.0 | auth, client, core, data, events, http, jobs, mail, mcp, panel, storage, testing, ui, workflows | `@clack/prompts`, `change-case`, `cli-table3`, `leven`, `yoctocolors`                                                                                                                           | —                                                                            |

## 3. Observations (Analysis)

1. **Version skew is real:** two packages are `0.1.0` (`jobs-pg-boss`, `mail-resend`),
   two are `0.0.1` (`ui-kit`, `panel`), the rest are `1.0.0`. The products are the
   least mature part of the tree.
2. **`core` is genuinely the foundation:** no internal dependency, and 14 packages
   depend on it. `ui-kit` is the only other package with no internal dependency.
3. **`http` is not a pure runtime layer:** it depends on `data` and `events`, so the
   HTTP engine package also owns integration concerns. This is an architectural
   boundary question for the greenfield design, not necessarily a defect.
4. **`cli` and `testing` are integration hubs:** 14 and 13 internal dependencies.
   They are expected to be heavy, but they also mean most of the tree is exercised
   by two packages.
5. **Adapters are correctly separated:** `jobs-pg-boss` and `mail-resend` depend
   only on their parent engine, so the provider-adapter convention holds in the
   manifests.
6. **React is a peer, not a dependency, everywhere it appears** (`auth`, `client`,
   `ui`, `ui-kit`, `panel`), which keeps the server runtime free of a React
   dependency. `panel` declares only `react` as a peer while `client`/`ui` declare
   `react` and `react-dom`: an inconsistency to review.
7. **`@standard-schema/utils` lives in `core`**, which is consistent with the
   Standard Schema interface being a core contract.
