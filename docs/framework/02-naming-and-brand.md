# 02 — Naming and brand

## The product

- **Name**: Kwiva.
- **Pronunciation**: `KWI-va` (rhymes with "I've a").
- **Capitalization**: Kwiva for the product and framework; **Kwiva Framework**
  in the CLI banner and version metadata; `kwiva` for the CLI; `@kwivajs/*` for
  npm packages.

## The ecosystem

| Thing                 | Name                           | Notes                                       |
| --------------------- | ------------------------------ | ------------------------------------------- |
| Organization          | `github.com/kwiva-dev`         | Source of truth for repos, issues, releases |
| Main repository       | `github.com/kwiva-dev/kwiva`   | Monorepo root                               |
| Documentation         | `docs/framework/` in this repo | The spec docset                             |
| npm scope             | `@kwivajs/*`                   | Public registry, one package per concern    |
| CLI binary            | `kwiva`                        | Installed as `@kwivajs/cli`                 |
| Website and docs site | Roadmap (M8)                   | Generated from this docset                  |

## Vocabulary

| Term               | Meaning                                                                                                                                      |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| app                | A user project assembled with `defineApp`.                                                                                                   |
| application        | What ships: API + pages + jobs, served by one process.                                                                                       |
| construct          | An app-facing building block exposed as a factory (`defineX`).                                                                               |
| factory            | The `defineX` function that creates a construct.                                                                                             |
| route              | A named endpoint with `input`, `output`, and a handler.                                                                                      |
| route id           | `controller.path` — e.g. `posts.get` maps to `client.posts.get`.                                                                             |
| controller         | A named group of routes (`defineController`).                                                                                                |
| middleware         | A pipeline step running around a route (`defineMiddleware`).                                                                                 |
| service            | A unit of business logic, route-agnostic (`defineService`).                                                                                  |
| model              | A persisted entity with fields and relations (`defineModel`).                                                                                |
| repository         | The typed data access surface for a model.                                                                                                   |
| migration / seeder | Schema and data change artifacts.                                                                                                            |
| policy             | An authorization rule tied to a resource (`definePolicy`).                                                                                   |
| session            | The authenticated state attached to a request.                                                                                               |
| disk               | A named storage target configured in `src/config/storage.ts`; reached with `storage.disk(name)` (ADR-0018).                                  |
| tsvector           | The Postgres generated column (`search_vector`) and GIN index that back a model's declared full-text search (ADR-0020).                      |
| tool               | An MCP operation exposed to agents — generated as `{model}_{action}` / `{controller}_{action}`, or declared with `defineMcpTool` (ADR-0021). |
| page / layout      | Renderable UI units — pages (`definePage`), layouts by folder convention (`src/ui/layouts/`).                                                |
| client             | The typed RPC surface for an app (config-built singleton).                                                                                   |
| hooks              | Client data helpers: `useList`, `useResource`, `useMutation`, `useInfiniteList`.                                                             |
| job / event / task | Background, broadcast, and scheduled units of work.                                                                                          |
| channel            | A named WebSocket subscription topic for pub/sub broadcasting.                                                                               |
| subscription       | A client-side connection to a server-pushed stream via `useWsSubscription`.                                                                  |
| presence           | Join/leave tracking for WebSocket connections in a channel.                                                                                  |
| broadcast          | Server-side emit of events to all subscribers of a channel.                                                                                  |
| engine             | A sealed dependency wrapped by exactly one `@kwivajs/*` package.                                                                             |
| wrapper package    | The `@kwivajs/*` package that owns an engine.                                                                                                |
| pipeline           | The ordered request phases in `11-server.md#request-lifecycle`.                                                                              |

## Naming rules

- Factories are `define<Construct>`, always registered through `defineApp`.
- Packages are `@kwivajs/<concern>` (core, http, data, auth, client, ui, cli,
  jobs, events, tasks, mail, config, storage, search, mcp).
- CLI generators are `kwiva make:<construct>` and match a factory one to one;
  `kwiva make:mcp-tool` writes `src/app/mcp/tools/` and consts end in `Tool`.
- Route ids use `lowerCamel` names: `posts.get`, `posts.update`, `auth.login`.
- Config keys use `camelCase` in `src/config/*.ts` sections.

## Brand voice

The documentation uses the present tense, concrete examples, and the sentence
"declared with its factory and registered through `defineApp`" as a running
theme. Contribute against this docset: the spec, the examples, and the generators
must agree on names and behavior at all times.
