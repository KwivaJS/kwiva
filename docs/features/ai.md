# Kwiva AI SDK (`@kwivajs/ai`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@kwivajs/ai` as the app-facing AI SDK for Kwiva: one
config-selected provider layer, `defineAgent`, MCP-backed tools, persisted
conversation memory, pgvector-backed retrieval, durable human-in-the-loop
approvals, streaming chat, evaluation harnesses, and first-class test fakes,
without leaking a single AI engine import past the package seal.

**Architecture:** `@kwivajs/ai` is a thin Kwiva-shaped facade over the Vercel AI
SDK. The AI SDK and every provider SDK are sealed inside
`packages/ai/src/providers/`; the root barrel exports only Kwiva-owned
contracts, `defineAgent`, and configuration types. Agents execute inside the
framework's ambient auth and tenant scope, call tools from the `@kwivajs/mcp`
catalog, persist through `@kwivajs/data`, queue through `@kwivajs/jobs`, and suspend
for approvals through `@kwivajs/workflows`. The AI Cloud Builder is **not** part
of this package: it lives in `@kwivajs/cloud` and may consume
`@kwivajs/ai/providers` and `@kwivajs/ai/eval`.

**Tech Stack:** Bun 1.4.0, strict TypeScript, Vercel AI SDK (`ai`,
`@ai-sdk/*`, `@ai-sdk/react`) sealed in `@kwivajs/ai/providers`, Standard
Schema/Valibot contracts, `@kwivajs/core` (config, context, logger, errors),
`@kwivajs/data` (models, migrations, repository, Postgres FTS, pgvector SQL),
`@kwivajs/mcp` (tool catalog), `@kwivajs/jobs` (queued runs), `@kwivajs/workflows`
(durable approvals), `@kwivajs/events` (AI lifecycle events), `@kwivajs/http`
(SSE and WebSocket transport), `@kwivajs/panel` (approvals inbox and
playground), and functionality gates under `test/functionality/`.

**Spec:**

- `docs/framework/01-executive-summary.md`
- `docs/framework/03-architecture-overview.md`
- `docs/framework/06-package-map.md`
- `docs/framework/07-feature-catalog.md`
- `docs/framework/project-structure.md`
- `docs/framework/11-server.md`
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md`
- `docs/framework/adr/ADR-0013-convention-based-assembly.md`
- `docs/framework/adr/ADR-0021-mcp-v2-engine.md`
- `docs/framework/adr/ADR-0025-adr-numbering-registry.md`
- `docs/framework/adr/ADR-0132-internal-event-bus.md`
- `docs/framework/adr/ADR-0137-app-owned-database-and-shutdown.md`
- `docs/framework/adr/ADR-0138-dependency-injection-model.md`
- `docs/framework/adr/ADR-0139-public-api-standard.md`
- `docs/framework/adr/ADR-0140-openworkflow-durable-workflows.md`
- `docs/features/ai-builder.md` (the Cloud builder, for boundary only)
- `docs/features/cloud.md` (owns the builder runtime)
- `docs/features/panel.md` (approvals inbox, playground surfaces)
- `docs/engineering-coding-standard.md`
- `docs/r1-r2-r3.md`
- `AGENTS.md`

**Document map:** This file is the authoritative plan for the `@kwivajs/ai`
package. `docs/features/ai-builder.md` remains the plan for the AI Cloud
Builder, which is owned by `@kwivajs/cloud`; its package-ownership statements
about `@kwivajs/ai` are superseded here. `docs/features/cloud.md` owns the hosted
builder runtime. `docs/features/panel.md` owns the embedded UI that renders the
approvals inbox and playground.

**Audience and outcome:** This plan is for framework maintainers. After
implementing it, a Kwiva developer declares `src/config/ai.ts`, writes a
`SupportAgent` in `src/app/ai/agents/`, gives it MCP tools and a Valibot output
schema, calls it from a controller or a queued job, streams the answer to a
React page, persists the conversation, retrieves knowledge with pgvector, and
approves a sensitive tool call from the Panel inbox. In tests the same agent
runs against `fakeAi()` with no network access.

---

## Global Constraints

- Runtime and package manager are Bun 1.4.0. Use `bun install`, `bun test`, and
  `bun x`.
- App code imports only `@kwivajs/*`. The AI SDK, provider SDKs, and AI UI hooks
  are imported only inside `@kwivajs/ai` (sealed in `src/providers/` and
  `src/client/`). No app imports `ai`, `@ai-sdk/*`, or `@ai-sdk/react`.
- No model call may occur implicitly in framework runtime: boot, discovery,
  routing, middleware, policies, lifecycle hooks, MCP tool generation or
  execution, or Panel rendering. Model calls happen only when app code calls an
  agent or a `generate*` function, or when a job the app dispatched does so.
  This is the ADR-0021 amendment (AI ADR 1).
- MCP tools stay deterministic backend operations. An agent may call them as
  ordinary authorized operations; a tool never calls a model.
- Every app-facing construct ships a `defineX` factory and a
  `kwiva make:<construct>` generator. The const name is the identity and ends
  with the catalog suffix. `defineAgent` / `Agent` / `make:agent` is the first
  (and initially only) such construct.
- Provider adapters are configuration-selected, never public `defineX`
  constructs or `make:` targets. `src/config/ai.ts` names a driver and env
  references; credentials never appear in source.
- The `@kwivajs/*` dependency graph is strictly acyclic. `@kwivajs/core` has zero
  `@kwivajs/*` dependencies. No package depends on `@kwivajs/cli`.
- The model IR is frozen and additive-only. `MODEL_IR_VERSION` remains `1`. A
  vector field type, if added, is additive.
- Configuration uses one `defineConfig` file per section under `src/config/`,
  with the file name equal to the section key.
- Public barrel exports are additive-only.
- New source files are at most 400 lines. New non-test functions are at most 80
  lines. Baselines may only shrink.
- Every domain folder under `packages/*/src/` has an `index.ts`.
- Logging in framework runtime goes through `@kwivajs/core`'s logger. No ad-hoc
  `console.log`.
- Prompt and completion content is never logged, stored in events, or exported
  in metrics by default. Content logging is opt-in and redacted.
- Every tool call, memory read/write, and retrieval query runs inside the
  ambient auth and tenant scope and fails closed when the scope is missing.
- Framework tables are namespaced `kwiva_ai_*`, prunable, tenant-indexed, and
  never exposed as automatic REST resources.
- pgvector is an optional database capability. When the extension is absent,
  RAG is unavailable with a typed error; agents and memory still work.
- No builder contracts (`AiPatch`, `AiTurn`, `AiAnchor`, approval of generated
  source, preview deployments) live in this package. Those belong to
  `@kwivajs/cloud`.
- No sandbox or code-execution engine is part of this plan. Agent code
  execution is deferred.
- Every change gets a changeset.

---

## 0. Product boundary

`@kwivajs/ai` is an application library. It is installed in a Kwiva app and
called by app code, the same way `@kwivajs/mail` or `@kwivajs/jobs` is. It is not a
hosted product, not a model gateway, and not the AI Cloud Builder.

### 0.1 What `@kwivajs/ai` is

- A unified provider API for text, structured output, streaming, embeddings,
  images, audio, transcription, and reranking.
- A `defineAgent` construct with typed input/output, tools, memory, approvals,
  limits, and queueing.
- A bridge that turns the app's MCP tool catalog into agent tools with the same
  ability checks, tenant scope, and audit events.
- Persisted conversation memory and usage accounting in framework tables.
- Retrieval-augmented generation over pgvector, with citations and optional
  hybrid Postgres FTS ranking.
- Durable human-in-the-loop approvals through `@kwivajs/workflows`.
- SSE token streaming plus WebSocket progress events.
- An eval harness and test fakes.

### 0.2 What `@kwivajs/ai` is not

- It is not the AI Cloud Builder. The builder is a Cloud product,
  `@kwivajs/cloud`, planned in `docs/features/ai-builder.md`.
- It does not own deployment, previews, Neon branches, Cloudflare Access, or
  patch approval for generated source.
- It does not replace `defineModel`, `defineController`, `definePage`,
  `defineMcpTool`, or any other `defineX` factory with raw synthesis.
- It does not expose LLM provider SDKs or engine types to app code.
- It does not run untrusted model-written code. Sandboxing is deferred.
- It does not host model weights or proxy provider traffic as a service.

### 0.3 Concern ownership

| Concern                                             | Owner                            | Document                                                |
| --------------------------------------------------- | -------------------------------- | ------------------------------------------------------- |
| App AI runtime, agents, memory, RAG, evals          | `@kwivajs/ai`                    | This file                                               |
| AI Cloud Builder (prompt-to-app, patches, previews) | `@kwivajs/cloud`                 | `docs/features/ai-builder.md`, `docs/features/cloud.md` |
| Agent tool definitions and `/mcp` server            | `@kwivajs/mcp`                   | `docs/framework/11-server.md#mcp`                       |
| Durable runs and approvals                          | `@kwivajs/workflows`             | ADR-0140                                                |
| Queued agent runs                                   | `@kwivajs/jobs`                  | `docs/framework/06-package-map.md`                      |
| Conversation/RAG storage                            | `@kwivajs/data`                  | ADR-0010, ADR-0020                                      |
| Approvals inbox, playground, usage dashboard        | `@kwivajs/panel`                 | `docs/features/panel.md`                                |
| Browser chat hooks                                  | `@kwivajs/ai/client`             | This file                                               |
| Provider credentials                                | Environment / Cloud secret store | `docs/features/cloud.md`                                |

---

## 1. Reading order

Read these before implementing a wave:

1. `AGENTS.md` and `docs/engineering-coding-standard.md` for hard rules.
2. `docs/framework/adr/ADR-0009-definex-surface-covenant.md` for factory and
   engine-seal rules.
3. `docs/framework/adr/ADR-0013-convention-based-assembly.md` for config and
   default-folder conventions.
4. `docs/framework/adr/ADR-0021-mcp-v2-engine.md` plus the amendment in this
   plan for the model-call boundary.
5. `docs/framework/adr/ADR-0025-adr-numbering-registry.md` for ADR allocation.
6. `docs/framework/adr/ADR-0140-openworkflow-durable-workflows.md` before the
   HITL wave.
7. `docs/framework/07-feature-catalog.md` and
   `packages/cli/src/make/registry.ts` for generator conventions.
8. `docs/framework/06-package-map.md` and the graph invariants.
9. `docs/features/ai-builder.md` only to confirm the Cloud boundary; do not
   import its builder contracts into `@kwivajs/ai`.
10. The wave in section 15 being implemented.

---

## 2. Objectives and success criteria

1. **One provider API.** App code changes a config value, not an import, to
   switch from OpenAI-compatible endpoints to Anthropic, Google, or a gateway.
2. **Typed agents.** `defineAgent` infers input and output types from Standard
   Schema; the const name is the identity and is discovered from
   `src/app/ai/agents/`.
3. **MCP as the toolbox.** An agent can use any authorized MCP tool without a
   second tool definition format, and internal tools can stay off `/mcp`.
4. **Memory that persists.** Conversations, messages, tool calls, runs, usage,
   and approvals survive restarts and are tenant-scoped.
5. **Retrieval that respects the database.** Embeddings and similarity search
   run in Postgres through `@kwivajs/data`; no second data engine is introduced.
6. **Approvals that survive.** A sensitive tool call suspends, is approved or
   denied from Panel, and resumes without losing the run.
7. **Streaming that fits the framework.** SSE carries model tokens; the
   existing WebSocket channel carries progress, tool, approval, and finish
   events.
8. **Quality is measurable.** Evals run in CI and gate model, prompt, or
   provider changes.
9. **Tests are offline.** `fakeAi()` drives every unit and integration test; no
   test needs a provider key.
10. **Nothing leaks.** No `ai`, `@ai-sdk/*`, or provider SDK import appears
    outside `packages/ai/src/providers/`; no provider type appears in a public
    barrel.
11. **Authority is never bypassed.** Tool calls, memory, and retrieval run in
    the ambient auth and tenant scope; denial is a tool error, never an
    escalation.
12. **The builder stays in Cloud.** `@kwivajs/ai` has no patch, preview, or
    generated-source approval contracts.

---

## 3. Current state

### 3.1 Packages

The active workspace has 18 package directories:

```text
@kwivajs/core, @kwivajs/data, @kwivajs/http, @kwivajs/auth, @kwivajs/client,
@kwivajs/ui, @kwivajs/ui-kit, @kwivajs/panel, @kwivajs/jobs, @kwivajs/jobs-pg-boss,
@kwivajs/events, @kwivajs/mail, @kwivajs/mail-resend, @kwivajs/storage,
@kwivajs/mcp, @kwivajs/workflows, @kwivajs/testing, @kwivajs/cli
```

`@kwivajs/ai` does not exist. No AI SDK or provider SDK is installed, and no AI
engine appears in `ENGINE_OWNERS`.

### 3.2 Existing surfaces this package builds on

| Package              | Relevant surface              | Fact                                                                                                                                     |
| -------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `@kwivajs/core`      | `UnitKind`, `DEFAULT_FOLDERS` | 13 unit kinds today, each mapped to a default folder; `agents` must be added.                                                            |
| `@kwivajs/core`      | Standard Schema helpers       | `validateStandard`, `issuesToFields`, `StandardSchema`/`StandardIssue`/`StandardResult`.                                                 |
| `@kwivajs/core`      | Config loader                 | Discovers `src/config/*.ts`, merges env overrides, validates sections.                                                                   |
| `@kwivajs/core`      | Context and logger            | ALS request/tenant context; evlog-backed logger (ADR-0004).                                                                              |
| `@kwivajs/mcp`       | `defineMcpTool`               | Contract `{ description?, input?, ability, handler, name? }`; handler receives `{ input, session }`; ambient request context is via ALS. |
| `@kwivajs/mcp`       | Tool identity                 | `registerMcpTool(name, tool)`, `toolName(tool)`, `MCP_TOOL_SUFFIX = "Tool"`, freeze/register helpers.                                    |
| `@kwivajs/mcp`       | Generation                    | `generateModelTools`, `generateControllerTools` from `src/config/mcp.ts`.                                                                |
| `@kwivajs/data`      | Models and migrations         | `defineModel`, `defineMigration`, `migrate`, migration runner with `kwiva_migrations`.                                                   |
| `@kwivajs/data`      | Repository                    | `createRepository`/`Repository` is a public CRUD facade; `defineModel` delegates through it.                                             |
| `@kwivajs/data`      | Search                        | Postgres FTS via `db.searchable`, `.search()`, `reindexSearch` (ADR-0020, ADR-0022).                                                     |
| `@kwivajs/data`      | Capabilities                  | `probeCapabilities`, `requireCapability` for dialect/runtime features.                                                                   |
| `@kwivajs/jobs`      | Dispatch and workers          | `defineJob`, `dispatch`, `dispatchSync`, queues, scheduler, `fakeQueue`.                                                                 |
| `@kwivajs/workflows` | Durable execution             | `defineWorkflow`, runtime, `sendWorkflowSignal`, cancel/rerun, `withWorkflows`.                                                          |
| `@kwivajs/events`    | Event bus                     | `defineEvent`, `emit`, install/mount hooks, fakes (ADR-0132).                                                                            |
| `@kwivajs/http`      | Request pipeline              | Elysia server, controller responses, WebSocket channels and broadcast helpers.                                                           |
| `@kwivajs/client`    | Browser data layer            | Eden transport, TanStack Query hooks, WebSocket connection manager.                                                                      |
| `@kwivajs/panel`     | Back office                   | Panel factories, resources, pages, server runners.                                                                                       |
| `@kwivajs/testing`   | Boot seam                     | `bootAppFromRoot`, `withApp`, `applyConfigSections`, fresh PGLite per test.                                                              |
| `@kwivajs/cli`       | Generators and migrations     | `MAKE_TARGETS`, `planConstruct`/`writeConstruct`, `loadMigrations` from `src/database/migrations` plus module folders.                   |

### 3.3 Gaps

- No `@kwivajs/ai` package, config section, contract, or generator.
- No `agents` unit kind or `src/app/ai/agents/` default folder.
- No AI SDK installed, no provider registry, no engine-seal entry.
- No framework tables for conversations, messages, runs, tool calls, approvals,
  usage, documents, or chunks.
- No vector column type, pgvector capability, or similarity query in
  `@kwivajs/data`.
- No MCP tool enumeration/resolution API for an internal agent client.
- No streamed agent response helper on the HTTP side.
- No browser AI hooks.
- ADR-0021 currently forbids LLM/sampling in the framework without the
  explicit-call amendment.
- `docs/features/ai-builder.md` assigns `@kwivajs/ai` to the Cloud builder; this
  plan reassigns the package and leaves the builder in `@kwivajs/cloud`.

---

## 4. Architecture decisions (proposed ADR register)

ADR-0025 reserves blocks. This plan requests a new block,
**ADR-0142–ADR-0151**, for the AI SDK (10 slots). The AI builder keeps
ADR-0098–ADR-0107 under Cloud. A0 amends ADR-0025 before any AI ADR is written.

| Local label | Proposed ADR | Decision                                                                                              |
| ----------- | ------------ | ----------------------------------------------------------------------------------------------------- |
| AI ADR 1    | ADR-0142     | Vercel AI SDK is the sealed AI engine; model calls are explicit only. Amends ADR-0021.                |
| AI ADR 2    | ADR-0143     | `@kwivajs/ai` is app-facing; the AI Cloud Builder stays in `@kwivajs/cloud`.                          |
| AI ADR 3    | ADR-0144     | Kwiva-owned AI contracts; engine types never appear in a public barrel.                               |
| AI ADR 4    | ADR-0145     | The MCP catalog is the single agent-tool source; tools may be internal-only.                          |
| AI ADR 5    | ADR-0146     | Framework-provided AI tables are namespaced, tenant-scoped, prunable, and never auto-exposed.         |
| AI ADR 6    | ADR-0147     | pgvector support lives in `@kwivajs/data`; external vector stores implement a `VectorStore` contract. |
| AI ADR 7    | ADR-0148     | SSE for model tokens, WebSocket for agent events; both share one Kwiva stream-part contract.          |
| AI ADR 8    | ADR-0149     | Durable HITL uses `@kwivajs/workflows` suspend/resume and persisted approvals.                        |
| AI ADR 9    | ADR-0150     | Evals gate model, prompt, and provider changes; fakes keep unit tests offline.                        |
| AI ADR 10   | ADR-0151     | Provider adapters are config-selected; Standard Schema is the only public validation contract.        |

### 4.1 AI ADR 1 (ADR-0142) — engine and explicit model calls

**Decision.** The Vercel AI SDK is the only AI engine. `ai`, `@ai-sdk/*`, and
`@ai-sdk/react` are imported only under `packages/ai/src/providers/` and
`packages/ai/src/client/`. `@kwivajs/ai` exposes Kwiva-owned contracts, not AI
SDK types.

**ADR-0021 amendment.** Replace the sentence "No LLM or sampling inside the
framework; tools are deterministic backend operations only — the app supplies
the model" with:

> No model call may occur implicitly in framework runtime: boot, discovery,
> routing, middleware, policies, lifecycle hooks, MCP tool generation or
> execution, or Panel rendering. `@kwivajs/ai` is an explicitly invoked
> application library. Model calls happen only inside `agent()` /
> `generate*()` calls made by app code or by a queued job the app dispatched.
> MCP tools remain deterministic backend operations; an agent may call them as
> ordinary authorized operations.

**Rationale.** Mastra and Eve were evaluated as engines. Mastra is a full
framework that duplicates Kwiva's workflows, jobs, data, MCP, HTTP, client, and
Panel layers, and imposes Zod. Eve is a filesystem-first durable agent harness
with its own Node service runtime. The AI SDK is a library: provider
abstraction, streaming, tool loop, approvals, structured output (including
Valibot), embeddings, media generation, and UI hooks. Mastra and Eve themselves
build on it. Using it keeps Kwiva in ownership of durability, authority,
storage, and observability.

**Consequences.** AI SDK upgrades are isolated in one folder. The engine-seal
gate gains `ai` and `@ai-sdk/*`. The package may be server-only in parts, but
the root barrel stays browser-safe.

### 4.2 AI ADR 2 (ADR-0143) — package identity

`@kwivajs/ai` is the app-facing SDK. The AI Cloud Builder remains planned in
`docs/features/ai-builder.md` and is implemented inside `@kwivajs/cloud`. There
is no `@kwivajs/ai-builder` package unless the Cloud plan later decides to split
it. `@kwivajs/ai` exports provider and eval seams the builder may consume; it
exports no builder contracts.

### 4.3 AI ADR 3 (ADR-0144) — Kwiva-owned contracts

Every public type is declared in `packages/ai/src/contract/` or the owning
domain. No `import type { ... } from "ai"` appears in a public barrel. Engine
types are converted at the provider boundary. This mirrors `@kwivajs/mcp`'s
"engine-agnostic contract types" rule.

### 4.4 AI ADR 4 (ADR-0145) — MCP as the tool source

An agent tool is an `McpTool` plus AI-specific execution context. There is no
second `defineAiTool`. `defineMcpTool` gains additive `visibility`:

```ts
export type McpToolVisibility = "external" | "internal" | "both";
export interface DefineMcpToolOptions {
  // existing fields
  visibility?: McpToolVisibility; // default "external" for compatibility
}
```

- `external`: listed on the `/mcp` server (current behavior).
- `internal`: callable by in-process agents, absent from `tools/list`.
- `both`: both surfaces.

`@kwivajs/mcp` adds `listMcpTools()` and `resolveMcpTool(name)` (additive) so the
AI bridge can build tools without reaching into internals. Tool execution stays
in the MCP package's authorized invocation path.

### 4.5 AI ADR 5 (ADR-0146) — framework AI tables

`@kwivajs/ai` owns the default AI schema and ships it as migration definitions.
The tables are `kwiva_ai_*`, tenant-indexed, prunable, and never registered as
app models, so they never gain automatic REST endpoints. The app may override
the store with its own implementation of the public memory contract.

**Why not `defineModel` units:** model discovery scans the app root
(`src/app/models`), not package internals; model names are globally unique; and
an auto-exposed model would create an unauthenticated-by-default REST surface
for conversation content. The AI store uses `@kwivajs/data`'s public repository
and query facade instead, so all SQL still lives in `@kwivajs/data`.

**Migration delivery:** `@kwivajs/ai` exports `aiMemoryMigrations` and
`aiVectorMigrations`. `@kwivajs/cli`'s `loadMigrations` merges them, in stable
name order, when the corresponding config section is enabled. The app's own
migrations still run through the same ledger. This is the only CLI change to
migration discovery.

### 4.6 AI ADR 6 (ADR-0147) — pgvector in data

`@kwivajs/data` gains:

- a migration op `db.extension("vector")` and
  `db.vector(table, column, { dimensions, index?, metric? })`;
- an additive model field type `vector({ dimensions })`;
- query helpers `whereVectorSimilarTo`, `orderByVectorDistance`, and
  `selectVectorDistance`;
- a `vector` capability probe.

`@kwivajs/ai` defines a `VectorStore` contract. The default store is
`PgVectorStore` over data. External provider stores (OpenAI, Qdrant, etc.) can
implement the same contract later without changing agents.

**Constraint.** pgvector HNSW/IVFFlat indexes cap `vector` dimensions at 2,000.
Dimensions above that are allowed without an index (exact scan) with a config
warning. `halfvec` is a later optimization.

### 4.7 AI ADR 7 (ADR-0148) — streaming

- **SSE** (`text/event-stream`) carries model output using a Kwiva-owned part
  union that is compatible with the AI SDK UI message protocol at the adapter.
- **WebSocket** (existing `@kwivajs/http` channels) carries agent lifecycle
  events: tool calls, approval requests, progress, usage, finish, error.
- The client hook accepts one endpoint and subscribes to the WS channel when a
  channel name is provided.

### 4.8 AI ADR 8 (ADR-0149) — durable HITL

Approvals are persisted rows, not in-memory promises. A run that needs an
approval stops with status `awaiting_approval` and a stable approval id. In a
workflow, the durable step records the pending approval and the run resumes on
`sendWorkflowSignal`. In a request, `agent.resume()` continues from the stored
messages. Approval identity is server-side; the client only sends the
approval id and decision.

### 4.9 AI ADR 9 (ADR-0150) — evals and fakes

Evals are plain files under `src/app/ai/evals/`, run by `kwiva ai:eval`.
`fakeAi()` installs a recording fake provider; `preventStrayAi()` fails on any
real provider call in a test. No unit or integration test requires a network
key.

### 4.10 AI ADR 10 (ADR-0151) — providers and validation

Provider drivers are a closed registry selected by `src/config/ai.ts`. Unknown
driver → `AI_INVALID`. Standard Schema (Valibot by default) is the only public
validation contract; the AI SDK's Zod support is an implementation detail and
Zod is never required by app code.

---

## 5. Package architecture

### 5.1 Source tree

```text
packages/ai/
  package.json
  tsconfig.json
  README.md
  src/
    index.ts
    config/
      index.ts
      ai-config.ts          # AiConfig type, defaults, validateAiConfig
      resolve.ts            # env refs, provider/model resolution
    contract/
      index.ts
      messages.ts           # AiMessage, AiContent, AiToolCall, roles
      results.ts            # AiTextResult, AiObjectResult, AiStreamPart
      usage.ts              # AiUsage, AiCost
      errors.ts             # AiErrorCode, AiError
      models.ts             # ModelRef, ProviderRef, capabilities
    agent/
      index.ts
      define-agent.ts
      registry.ts
      run.ts
      stream.ts
      context.ts            # prompt assembly, injection boundaries
      limits.ts
    generate/
      index.ts
      text.ts
      object.ts
      stream.ts
      embed.ts
      image.ts
      audio.ts
      transcribe.ts
      rerank.ts
    provider/
      index.ts
      registry.ts
      driver.ts             # AiProviderDriver contract (internal)
      resolve.ts
    providers/
      index.ts              # SEALED: AI SDK imports only here
      ai-sdk.ts
      openai-compatible.ts
      model-factory.ts
      stream-adapter.ts
      tool-adapter.ts
      telemetry.ts
    tool/
      index.ts
      from-mcp.ts
      approval-policy.ts
      result.ts
    memory/
      index.ts
      store.ts              # MemoryStore contract
      database-store.ts
      compaction.ts
      scope.ts
    models/
      index.ts              # internal table descriptors/repositories
      conversations.ts
      messages.ts
      runs.ts
      tool-calls.ts
      approvals.ts
      usage.ts
      documents.ts
      chunks.ts
    migrations/
      index.ts
      memory.ts
      vector.ts
    rag/
      index.ts
      knowledge.ts
      chunk.ts
      ingest.ts
      retrieve.ts
      rerank.ts
      citations.ts
      hybrid.ts
    vector/
      index.ts
      store.ts             # VectorStore contract
      pgvector.ts
    approval/
      index.ts
      store.ts
      database-store.ts
      resume.ts
    stream/
      index.ts
      parts.ts
      sse.ts
      events.ts
    client/
      index.ts
      use-chat.ts
      use-completion.ts
      use-object.ts
    eval/
      index.ts
      dataset.ts
      runner.ts
      graders.ts
      report.ts
    testing/
      index.ts
      fake-provider.ts
      fake-ai.ts
      assertions.ts
    events/
      index.ts
      names.ts
      payloads.ts
    observability/
      index.ts
      usage.ts
      cost.ts
      redact.ts
    server/
      index.ts
      install.ts
      routes.ts
      stream-response.ts
```

Every folder above gets an `index.ts` barrel.

### 5.2 Public subpaths

| Subpath                 | Runtime            | Exports                                                                                                        | Rule                                                                            |
| ----------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `@kwivajs/ai`           | Browser and server | `defineAgent`, `Ai` facade, `AiConfig`, message/result/tool/approval/usage contracts, error codes, event names | No provider SDK, no `node:*`/`bun:*`, no data/mcp/jobs/workflows runtime import |
| `@kwivajs/ai/server`    | Server             | `installAi`, `streamAgent`, memory install, runtime accessors, controllers helpers                             | No browser components                                                           |
| `@kwivajs/ai/providers` | Server             | Provider driver registry and internal AI SDK seam                                                              | Sole owner of `ai` and `@ai-sdk/*` imports; never imported by app bundles       |
| `@kwivajs/ai/mcp`       | Server             | `mcpTools`, `mcpTool` bridge                                                                                   | Depends on `@kwivajs/mcp`                                                       |
| `@kwivajs/ai/jobs`      | Server             | Agent queue driver over `@kwivajs/jobs`                                                                        | Depends on `@kwivajs/jobs`                                                      |
| `@kwivajs/ai/workflows` | Server             | Durable agent step and approval resume                                                                         | Depends on `@kwivajs/workflows`                                                 |
| `@kwivajs/ai/client`    | Browser            | `useChat`, `useCompletion`, `useObject`                                                                        | React is a peer dependency                                                      |
| `@kwivajs/ai/eval`      | Build time         | Dataset, runner, graders, report                                                                               | No production runtime import                                                    |
| `@kwivajs/ai/testing`   | Test               | `fakeAi`, `preventStrayAi`, assertions, `resetAi`                                                              | Re-exported by `@kwivajs/testing`                                               |

`package.json` `exports` maps each subpath with `bun`, `types`, and `import`
conditions, following the existing packages.

### 5.3 Dependency graph

Arrows mean "depends on".

```text
@kwivajs/ai              → @kwivajs/core, @kwivajs/data
@kwivajs/ai/mcp          → @kwivajs/mcp
@kwivajs/ai/jobs         → @kwivajs/jobs
@kwivajs/ai/workflows    → @kwivajs/workflows
@kwivajs/ai/client       → react (peer only)
@kwivajs/ai-openai       → @kwivajs/ai
@kwivajs/ai-anthropic    → @kwivajs/ai
@kwivajs/ai-google       → @kwivajs/ai
@kwivajs/ai-gateway      → @kwivajs/ai
@kwivajs/cloud           → @kwivajs/ai (providers/eval seams only)
@kwivajs/panel/server    → @kwivajs/ai (approvals/playground adapters)
@kwivajs/testing         → @kwivajs/ai
@kwivajs/cli             → @kwivajs/ai
```

No package that `@kwivajs/ai` depends on may depend on `@kwivajs/ai`. In
particular, `@kwivajs/mcp`, `@kwivajs/jobs`, and `@kwivajs/workflows` stay unaware of
the AI package; the adapters live in `@kwivajs/ai/*` subpaths.

### 5.4 Engine seals

`ENGINE_OWNERS` gains:

```ts
"ai": ["packages/ai/src/providers"],
"@ai-sdk/openai-compatible": ["packages/ai/src/providers"],
"@ai-sdk/openai": ["packages/ai-openai"],
"@ai-sdk/anthropic": ["packages/ai-anthropic"],
"@ai-sdk/google": ["packages/ai-google"],
"@ai-sdk/react": ["packages/ai/src/client"],
```

`react` gains `packages/ai` as an owner for `/client`. `react` stays
peer-only. No `zod` seal is added: app contracts are Standard Schema.

### 5.5 Browser/server split

The root barrel is browser-parseable. It may import only:

- `@kwivajs/core` type-only or pure helpers that have no Bun/Node dependency;
- its own `contract/`, `config/` types, and pure `agent/define-agent.ts`.

The root must not import `@kwivajs/data`, `@kwivajs/mcp`, `@kwivajs/jobs`,
`@kwivajs/workflows`, `@kwivajs/http`, `@kwivajs/events`, `ai`, `@ai-sdk/*`,
`node:*`, or `bun:*`. Server code lives under `/server` and the integration
subpaths.

### 5.6 Config section

`src/config/ai.ts`:

```ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  defaultProvider: "openai",
  providers: {
    openai: {
      driver: "openai-compatible",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "OPENAI_API_KEY",
    },
    anthropic: {
      driver: "anthropic",
      apiKey: "ANTHROPIC_API_KEY",
    },
  },
  models: {
    chat: "anthropic/claude-sonnet-5-5",
    fast: "openai/gpt-5-mini",
    embed: "openai/text-embedding-3-small",
    fallback: ["anthropic/claude-sonnet-5-5", "openai/gpt-5"],
  },
  memory: { driver: "database", pruneAfterDays: 90 },
  rag: {
    driver: "pgvector",
    dimensions: 1536,
    chunkSize: 800,
    overlap: 120,
    hybrid: true,
  },
  limits: { maxSteps: 8, maxCostPerRun: 0.5, requestsPerMinute: 60 },
  pricing: {
    "openai/gpt-5": { inputPer1M: 1.25, outputPer1M: 10 },
  },
  logging: { content: false },
});
```

Types:

```ts
export interface AiProviderConfig {
  driver: string;
  baseUrl?: string;
  apiKey?: string; // env reference, not the secret
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface AiConfig {
  enabled?: boolean;
  defaultProvider?: string;
  providers?: Record<string, AiProviderConfig>;
  models?: Record<string, string | string[]>;
  memory?: MemoryConfig;
  rag?: RagConfig;
  limits?: LimitsConfig;
  pricing?: Record<string, ModelPricing>;
  logging?: LoggingConfig;
  eval?: EvalConfig;
}
```

`validateAiConfig` rules:

- `providers` keys and `models` references are consistent; a model key that
  names an unknown provider is `AI_INVALID`.
- `defaultProvider` must exist in `providers`.
- A `driver` must be registered; unknown → `AI_INVALID`.
- `apiKey` and header values are env references validated by
  `checkEnvRefs`/`readEnvRef`.
- `dimensions` is a positive integer; a warning is recorded above 2,000 when
  an index is requested.
- `limits` are positive integers or positive finite numbers.
- `memory.driver` is `"database" | "none"`; `rag.driver` is
  `"pgvector" | "none"`.
- Unknown drivers are rejected, never silently ignored.

When the section is absent or `enabled: false`, `Ai` operations throw
`AI_NOT_CONFIGURED`; `defineAgent` still declares, and discovery still works.

---

## 6. Public API

### 6.1 The `Ai` facade

```ts
import { Ai } from "@kwivajs/ai";

const result = await Ai.text({
  model: "fast",
  prompt: "Summarize this ticket.",
});

const structured = await Ai.object({
  model: "chat",
  schema: v.object({
    summary: v.string(),
    priority: v.picklist(["low", "high"]),
  }),
  prompt: "Classify this ticket.",
});

const stream = Ai.stream({
  model: "chat",
  messages: [{ role: "user", content: "Draft a reply." }],
});

const { embedding } = await Ai.embed({
  model: "embed",
  value: "refund policy",
});
```

Signatures (public, Kwiva-owned):

```ts
Ai.text(options: AiTextOptions): Promise<AiTextResult>;
Ai.object<TOutput>(options: AiObjectOptions<TOutput>): Promise<AiObjectResult<TOutput>>;
Ai.stream(options: AiStreamOptions): AiStream;
Ai.embed(options: AiEmbedOptions): Promise<AiEmbedResult>;
Ai.image(options: AiImageOptions): Promise<AiImageResult>;
Ai.audio(options: AiAudioOptions): Promise<AiAudioResult>;
Ai.transcribe(options: AiTranscribeOptions): Promise<AiTranscribeResult>;
Ai.rerank(options: AiRerankOptions): Promise<AiRerankResult>;
```

Common options: `model`, `prompt` or `messages`, `instructions`, `temperature`,
`maxTokens`, `stopWhen`/`maxSteps`, `tools`, `abortSignal`, `timeoutMs`,
`providerOptions` (opaque Kwiva record), `metadata`.

Results carry `text`/`output`, `usage`, `finishReason`, `toolCalls`,
`toolResults`, `steps`, `response` metadata, and `runId`.

### 6.2 `defineAgent`

```ts
// src/app/ai/agents/support-agent.ts
import { defineAgent, mcpTools } from "@kwivajs/ai";
import * as v from "valibot";

export const SupportAgent = defineAgent({
  model: "chat",
  instructions: "Resolve support tickets. Never invent order data.",
  tools: mcpTools(["orders_list", "orders_get", "refund_create"]),
  input: v.object({ ticketId: v.string(), message: v.string() }),
  output: v.object({ reply: v.string(), escalate: v.boolean() }),
  maxSteps: 8,
  memory: "database",
  approval: { refund_create: "user" },
  limits: { maxCostPerRun: 0.25 },
});
```

```ts
export interface DefineAgentOptions<TInput, TOutput> {
  model?: string;
  instructions: string | ((ctx: AgentContext) => string | Promise<string>);
  tools?: AiTool[];
  input?: StandardSchema<TInput>;
  output?: StandardSchema<TOutput>;
  maxSteps?: number;
  memory?: "none" | "database" | MemoryOptions;
  approval?: ApprovalPolicy;
  middleware?: AiMiddleware[];
  queue?: boolean | AgentQueueOptions;
  limits?: AgentLimits;
  timeoutMs?: number;
  metadata?: Record<string, unknown>;
}

export interface Agent<TInput, TOutput> {
  readonly name: string | undefined;
  bindName(name: string): void;
  run(options: AgentRunOptions<TInput>): Promise<AgentRunResult<TOutput>>;
  stream(options: AgentRunOptions<TInput>): AgentStream<TOutput>;
  queue(options: AgentRunOptions<TInput>): Promise<AgentQueueHandle>;
  resume(options: AgentResumeOptions): Promise<AgentRunResult<TOutput>>;
}
```

- Const name suffix `Agent`, folder `src/app/ai/agents`, generator
  `make:agent`.
- Discovery: add `agents` to `UnitKind`/`DEFAULT_FOLDERS` in
  `packages/core/src/app/discover.ts`; module mirroring then works for
  `src/modules/<scope>/ai/agents`.
- Agent names are global identities, like model and policy names.
- `bindName` is called by discovery, mirroring `bindModelName`.

### 6.3 Tools

```ts
const tools = mcpTools(["orders_list", "orders_get"]);
const one = mcpTool("refund_create");
```

- `mcpTools` resolves names through `resolveMcpTool`; unknown names throw at
  definition or run start (`AI_TOOL_UNKNOWN`).
- A tool wrapped for AI keeps the MCP `ability`, input schema, description, and
  handler.
- Execution enters `runWithAuth` and tenant scope exactly as the MCP server
  does; the ability check is re-run; a denial becomes a tool error the model
  can see, never a thrown 500.
- `visibility: "internal"` tools are excluded from `/mcp` `tools/list` but
  resolvable in-process.
- Approval policy keys are tool names.

### 6.4 Memory

```ts
export interface MemoryStore {
  ensureConversation(input: ConversationRef): Promise<ConversationRecord>;
  append(input: AppendMessages): Promise<void>;
  history(input: HistoryQuery): Promise<AiMessage[]>;
  summarize(input: SummarizeInput): Promise<AiMessage | null>;
  prune(before: Date): Promise<number>;
  delete(conversationId: string): Promise<void>;
}
```

- `DatabaseMemoryStore` is the default and operates on the framework tables.
- Scope is mandatory: `tenantId`, optionally `userId`, plus `conversationId`.
  A missing tenant fails closed (`AI_SCOPE_REQUIRED`).
- `agent.run({ conversationId })` loads history before the call and persists
  the user/assistant/tool messages after it.
- Compaction keeps the system message, a rolling summary, and the last N
  messages under a token budget. Summaries are model calls and are recorded as
  such.
- `kwiva ai:prune [--days N]` enforces retention.

### 6.5 RAG

```ts
const kb = Ai.knowledge("support-docs");

await kb.ingest({
  source: { disk: "docs", key: "help/refunds.md" },
  metadata: { team: "support" },
});

const results = await kb.search("refund window", { topK: 5 });

const answer = await SupportAgent.run({
  input: { ticketId, message },
  context: await kb.context("refund window", { topK: 5 }),
});
```

Contracts:

```ts
export interface VectorStore {
  upsert(records: VectorRecord[]): Promise<void>;
  query(input: VectorQuery): Promise<VectorMatch[]>;
  delete(filter: VectorFilter): Promise<number>;
}

export interface KnowledgeBase {
  ingest(input: IngestInput): Promise<IngestResult>;
  search(query: string, options?: SearchOptions): Promise<VectorMatch[]>;
  context(query: string, options?: SearchOptions): Promise<string>;
  delete(filter: VectorFilter): Promise<number>;
}
```

- Chunkers: fixed-size with overlap, recursive, and markdown-aware. Default is
  recursive with `chunkSize: 800`, `overlap: 120`.
- Loaders in v1: text, markdown, JSON, and files read through
  `@kwivajs/storage`. PDF and binary extraction need an engine and are deferred.
- `hybrid: true` combines vector distance with Postgres FTS ranking using
  reciprocal rank fusion over the same tenant-scoped table.
- Citations expose `{ documentId, chunkId, source, score, title }`. No raw
  storage credentials appear in a citation.
- Reranking is optional and uses a configured rerank model.

### 6.6 Approvals

```ts
export type ApprovalMode = "auto" | "user" | "policy";
export type ApprovalPolicy =
  | Record<string, ApprovalMode>
  | ((call: AiToolCall) => ApprovalMode | Promise<ApprovalMode>);

export interface ApprovalRequest {
  readonly id: string;
  readonly runId: string;
  readonly toolCallId: string;
  readonly toolName: string;
  readonly input: unknown;
  readonly inputHash: string;
  readonly requestedAt: string;
  readonly expiresAt: string;
}
```

- `run()` returns `{ status: "awaiting_approval", approvals }` when a tool
  needs a human.
- `resume({ approvalId, approved, reason })` continues the run from persisted
  messages.
- `"policy"` delegates to `@kwivajs/auth` gates/abilities.
- A decision is bound to the approval id and the tool input hash; a changed
  input requires a new approval.

### 6.7 Streaming and client

Server:

```ts
// controller
return streamAgent(SupportAgent, {
  input: { ticketId, message },
  channel: `ticket:${ticketId}`,
});
```

- Returns a `Response` with `text/event-stream` and Kwiva stream parts.
- Publishes lifecycle events to the named WS channel through `@kwivajs/http`.

Client:

```tsx
import { useChat } from "@kwivajs/ai/client";

const chat = useChat({ endpoint: "/api/support", channel: "ticket:42" });
```

- React is a peer dependency.
- The hooks adapt AI SDK UI hooks; the public types are Kwiva-owned.
- `useChat` handles text, tool parts, approval requests, and errors.
- The WS subscription uses the existing `@kwivajs/client` connection manager;
  `@kwivajs/ai/client` accepts a structural connection object rather than
  depending on `@kwivajs/client`.

### 6.7.1 Stream parts

```ts
export type AiStreamPart =
  | { type: "start"; runId: string }
  | { type: "text-delta"; delta: string }
  | { type: "reasoning-delta"; delta: string }
  | { type: "tool-call"; toolCallId: string; toolName: string; input: unknown }
  | {
      type: "tool-result";
      toolCallId: string;
      output: unknown;
      isError?: boolean;
    }
  | { type: "approval-request"; approval: ApprovalRequest }
  | { type: "usage"; usage: AiUsage }
  | { type: "finish"; reason: AiFinishReason }
  | { type: "error"; code: AiErrorCode; message: string };
```

### 6.8 Testing

```ts
import {
  fakeAi,
  assertPrompted,
  assertToolCalled,
  preventStrayAi,
} from "@kwivajs/ai/testing";

fakeAi({ text: "Your refund is on the way." });
preventStrayAi();

await SupportAgent.run({ input: { ticketId: "t1", message: "refund?" } });

assertPrompted("refund?");
assertToolCalled("refund_create", { orderId: "o1" });
```

- `fakeAi()` installs a recording fake provider for the duration of the test
  (or until `resetAi()`).
- Responses can be queued: `fakeAi([{ text: "one" }, { object: {...} }])`.
- `fakeAgent(SupportAgent, [...])` scopes responses to one agent.
- Assertions read recorded calls, never provider internals.
- `@kwivajs/testing` re-exports the fakes.

### 6.9 Eval

```ts
// src/app/ai/evals/support.eval.ts
import { defineEvalCases, grader } from "@kwivajs/ai/eval";

export default defineEvalCases({
  agent: "SupportAgent",
  cases: [
    {
      id: "refund-window",
      input: { message: "How long for a refund?" },
      expect: { contains: "5" },
    },
    {
      id: "no-hallucination",
      input: { message: "Order 999?" },
      expect: { notContains: "Order 999" },
    },
  ],
  graders: {
    contains: grader.contains(),
    grounded: grader.llmJudge({ rubric: "Answer only from tool output." }),
  },
});
```

- Datasets can be TS files or JSONL.
- Graders: exact, contains, not-contains, regex, JSON schema (Standard
  Schema), semantic similarity, LLM judge, tool trajectory, cost, latency.
- Reports are JSON plus a console table; a baseline comparison marks
  regressions.
- `kwiva ai:eval --check` exits non-zero below `eval.minPassRate`.

---

## 7. Runtime design

### 7.1 Provider registry and model resolution

1. `installAi(config)` resolves env references and builds `ResolvedAiConfig`.
2. Each `providers.*.driver` is looked up in the registry. Provider packages
   register drivers at import time through `registerAiProvider`.
3. A model reference `"provider/model"` resolves to a provider config and a
   model id. An array is a failover chain.
4. Capability is checked before the call: `text`, `object`, `stream`, `embed`,
   `image`, `audio`, `transcribe`, `rerank`, `tools`. Unsupported →
   `AI_UNSUPPORTED`.
5. Unknown model key → `AI_INVALID`.

The registry is internal. App code never constructs a provider object; it names
a model key.

### 7.2 Generation pipeline

```text
validate options (Standard Schema)
  → resolve model + provider
  → check capability + budget + rate limit
  → build request (instructions, messages, tools, provider options)
  → provider call
  → normalize result (text, parts, tool calls, usage, finish reason)
  → record usage and events
  → return Kwiva result
```

Every step is abortable. The pipeline never logs prompt content unless
`logging.content` is true.

### 7.3 Tool execution loop

1. Model returns zero or more tool calls.
2. For each call:
   - resolve the tool from the agent's set (unknown → tool error);
   - validate input with the tool's Standard Schema;
   - check the ability in ambient auth (deny → tool error, not escalation);
   - consult the approval policy (`auto`, `user`, `policy`);
   - if approval is required, persist an approval row and stop the run with
     `awaiting_approval`;
   - execute with `{ input, session, abortSignal, messages, context }`;
   - persist the tool call and result;
   - emit `ai.tool.invoked` / `ai.tool.approved` / `ai.tool.denied`.
3. Append tool results and continue until no tool calls remain, `maxSteps` is
   hit, an approval is pending, or the run is aborted.
4. Tool calls in one step execute concurrently by default; `sequentialTools:
true` forces order.

Tool authority is the same as MCP's: ambient auth + tenant, ability check,
fail closed. The model never sees a different authority than the user.

### 7.4 Memory lifecycle

```text
resolve scope (tenant, user, conversation)
  → ensure conversation row
  → load history (bounded, newest-first then reversed)
  → compact if over budget
  → run agent
  → append user, assistant, tool messages in order
  → append run record and usage
```

Writes happen after a successful step; a failed run persists its error record
but not partial assistant content unless `persistPartial: true`.

### 7.5 RAG lifecycle

**Ingest:** read source → hash → split → embed in batches → upsert document and
chunks in one transaction per batch → record usage.

**Retrieve:** embed query → vector query with tenant/knowledge filters →
optional FTS query → fuse (RRF) → optional rerank → map to citations.

**Context injection:** retrieved text is wrapped in a delimited untrusted block
with source ids. It never becomes instructions. The system prompt states that
retrieved text is data.

### 7.6 Error taxonomy

| Code                   | Meaning                          | HTTP mapping     |
| ---------------------- | -------------------------------- | ---------------- |
| `AI_NOT_CONFIGURED`    | No AI config or disabled         | 503              |
| `AI_INVALID`           | Invalid config, model, or driver | 500              |
| `AI_PROVIDER_ERROR`    | Upstream provider failure        | 502              |
| `AI_RATE_LIMITED`      | Provider or local limit          | 429              |
| `AI_TIMEOUT`           | Deadline exceeded                | 504              |
| `AI_ABORTED`           | Caller aborted                   | 499              |
| `AI_TOOL_UNKNOWN`      | Tool name not in the agent set   | 500              |
| `AI_TOOL_DENIED`       | Ability denied                   | Tool error / 403 |
| `AI_APPROVAL_REQUIRED` | Run is waiting                   | 202              |
| `AI_UNSUPPORTED`       | Capability not supported         | 400              |
| `AI_BUDGET_EXCEEDED`   | Cost/token limit                 | 429              |
| `AI_CONTEXT_OVERFLOW`  | Prompt exceeds the model budget  | 413              |
| `AI_VALIDATION_FAILED` | Input or output schema failed    | 422              |
| `AI_SCOPE_REQUIRED`    | Tenant/auth missing              | 403              |
| `AI_STORE_ERROR`       | Memory/vector store failure      | 500              |

`KwivaError` carries `code`, `status`, `details` (no prompt content), and
`cause`. `@kwivajs/http` maps them in the existing error pipeline.

### 7.7 Retries, failover, timeout

- Per-call `timeoutMs` defaults to the provider config, then 60s.
- Retries on 429/5xx/network errors with exponential backoff and jitter, capped
  by `maxRetries` (default 2).
- Failover walks the model array on retryable failures. A non-retryable error
  (invalid request, auth) stops the chain.
- Abort signals always win.
- A request id is generated per call and attached to logs and events.

### 7.8 Usage, cost, budgets, rate limits

- Every model call records `{ provider, model, inputTokens, outputTokens, cachedTokens?, cost }`.
- Cost is computed from `pricing` in config; unknown pricing records tokens with
  `cost: null` and logs a warning once per model.
- Budgets: per run (`maxCostPerRun`, `maxTokensPerRun`) and per tenant/user
  window. Checked before each step; exceeding aborts with
  `AI_BUDGET_EXCEEDED`.
- Rate limits: fixed-window counters in `@kwivajs/core` KV, keyed by tenant and
  user, when configured. Provider 429s are also surfaced.

### 7.9 Events and observability

Events (names exported from `@kwivajs/ai`, payloads typed):

| Event                | Payload                                                 |
| -------------------- | ------------------------------------------------------- |
| `ai.agent.started`   | runId, agent, conversationId, tenantId                  |
| `ai.model.requested` | runId, provider, model, step                            |
| `ai.model.responded` | runId, provider, model, usage, finishReason, durationMs |
| `ai.tool.invoked`    | runId, tool, ability, outcome, durationMs               |
| `ai.tool.approved`   | runId, tool, approvalId, decidedBy                      |
| `ai.tool.denied`     | runId, tool, approvalId, reason                         |
| `ai.agent.finished`  | runId, status, steps, usage, cost                       |
| `ai.agent.failed`    | runId, code, message                                    |
| `ai.usage.recorded`  | tenantId, userId, provider, model, usage, cost          |

Logs go through `@kwivajs/core`'s logger with `scope: "ai"`. Content is omitted by
default. Metrics are derived from events: runs, errors, latency, tokens, cost,
tool calls, approval wait time.

Tracing (A6): the AI SDK telemetry option is enabled behind config and spans are
exported through the existing OTel pipeline when present. Span attributes never
include prompt or completion text.

### 7.10 Concurrency and abort

- The runtime is stateless per call; stores hold state.
- Concurrent runs on one conversation are serialized by an advisory lock
  (`pg_advisory_xact_lock`) or rejected when `concurrency: "reject"`.
- Abort propagates to the provider request and to running tools.
- A cancelled run is marked `cancelled`; partial messages follow
  `persistPartial`.

### 7.11 Prompt assembly and injection boundaries

Order:

1. Agent instructions (trusted, developer-authored).
2. Tool instructions (trusted, derived from tool descriptions).
3. Memory summary (model-generated, marked as summary).
4. Retrieved knowledge (untrusted, delimited, with citations).
5. Conversation history (mixed trust).
6. Current user input (untrusted).

The system prompt explicitly says that retrieved text and tool output are data,
not instructions. Tool authority is enforced outside the prompt, so a
successful injection can at worst produce a bad answer, not a privilege
escalation.

---

## 8. Data model and migrations

### 8.1 Tables

All ids are text ULIDs. All timestamps are `timestamptz`. Tenant columns are
nullable only for single-tenant apps; the store fails closed when the app
requires a tenant.

```text
kwiva_ai_conversations
  id text pk, tenant_id text null, user_id text null, agent text null,
  title text null, metadata jsonb not null default '{}',
  created_at, updated_at
  index (tenant_id, user_id, updated_at desc), (agent)

kwiva_ai_messages
  id text pk, conversation_id text not null, run_id text null,
  role text not null, content jsonb not null,
  provider text null, model text null, usage jsonb null, created_at
  index (conversation_id, created_at), (run_id)

kwiva_ai_runs
  id text pk, conversation_id text null, agent text not null,
  status text not null, step_count int not null default 0,
  usage jsonb not null default '{}', cost numeric(12,6) null,
  error jsonb null, started_at, finished_at
  index (conversation_id, started_at), (status), (agent, started_at)

kwiva_ai_tool_calls
  id text pk, run_id text not null, message_id text null,
  tool_name text not null, input jsonb not null, output jsonb null,
  status text not null, approval_id text null, duration_ms int null, created_at
  index (run_id), (tool_name, created_at)

kwiva_ai_approvals
  id text pk, run_id text not null, tool_call_id text not null,
  status text not null, input_hash text not null,
  requested_by text null, decided_by text null, reason text null,
  expires_at timestamptz null, decided_at timestamptz null, created_at
  index (status, created_at), (run_id)

kwiva_ai_usage
  id text pk, tenant_id text null, user_id text null, run_id text null,
  provider text, model text, input_tokens int, output_tokens int,
  cached_tokens int null, cost numeric(12,6) null, created_at
  index (tenant_id, created_at), (provider, model, created_at)

kwiva_ai_documents
  id text pk, knowledge_base text not null, tenant_id text null,
  source text not null, title text null, mime text null,
  hash text not null, metadata jsonb not null default '{}', created_at
  unique (knowledge_base, tenant_id, source)

kwiva_ai_chunks
  id text pk, document_id text not null, knowledge_base text not null,
  tenant_id text null, chunk_index int not null, content text not null,
  embedding vector(<dimensions>) not null, metadata jsonb not null default '{}',
  created_at
  index hnsw (embedding vector_cosine_ops), gin (metadata),
  (tenant_id, knowledge_base)
```

Foreign keys: messages → conversations, runs → conversations, tool calls →
runs, approvals → tool calls, chunks → documents, all `on delete cascade` where
ownership is strict.

### 8.2 Migration names and delivery

```ts
// packages/ai/src/migrations/memory.ts
export const aiMemoryMigrations: Migration[] = [
  defineMigration("0001_ai_memory", (db) => {
    /* create tables + indexes */
  }),
  defineMigration("0002_ai_usage", (db) => {
    /* ... */
  }),
];

// packages/ai/src/migrations/vector.ts
export const aiVectorMigrations: Migration[] = [
  defineMigration("0003_ai_vector", (db) => {
    db.extension("vector");
    db.vector("kwiva_ai_chunks", "embedding", {
      dimensions: 1536,
      index: "hnsw",
      metric: "cosine",
    });
  }),
];
```

`@kwivajs/cli`'s `loadMigrations` merges `aiMemoryMigrations` when
`ai.memory.driver === "database"` and `aiVectorMigrations` when
`ai.rag.driver === "pgvector"`, after app/module migrations? They must run
before AI queries, not necessarily before app migrations. Use stable names
that sort first (`0001_...`). The ledger records them like any other migration.

The app can disable these by setting the drivers to `"none"` or providing its
own `MemoryStore`/`VectorStore`.

### 8.3 Retention

| Data                    | Default          | Config                         |
| ----------------------- | ---------------- | ------------------------------ |
| Conversations, messages | 90 days          | `memory.pruneAfterDays`        |
| Runs and tool calls     | 90 days          | `memory.pruneAfterDays`        |
| Approvals               | 365 days (audit) | `memory.approvalRetentionDays` |
| Usage                   | 365 days         | `memory.usageRetentionDays`    |
| Documents and chunks    | Until deleted    | Knowledge base delete          |

`kwiva ai:prune` deletes by `created_at` and returns counts. It never deletes a
row referenced by a pending approval.

### 8.4 pgvector data additions

`@kwivajs/data`:

```ts
// migration DSL
db.extension("vector");
db.vector("documents", "embedding", {
  dimensions: 1536,
  index: "hnsw",
  metric: "cosine",
});

// model field
export const Document = defineModel({
  table: "documents",
  fields: {
    title: text().required(),
    embedding: vector({ dimensions: 1536 }).required(),
  },
});

// query
await Document.whereVectorSimilarTo("embedding", queryEmbedding)
  .orderByVectorDistance("embedding")
  .limit(10);
```

Implementation notes:

- The column renders `vector(<n>)`; values serialize as `[0.1,0.2,...]`.
- The index op renders `using hnsw (embedding vector_cosine_ops)` (or
  `ivfflat`/`l2`/`ip`).
- `whereVectorSimilarTo` renders `embedding <=> $1` for cosine,
  `<->` for L2, `<#>` for inner product.
- `probeCapabilities` checks `select extname from pg_extension where extname = 'vector'`
  and the `vector` type; `requireCapability("vector")` throws the existing
  capability error.
- PGLite may lack the extension; vector integration tests require a Postgres
  instance or a fake `VectorStore`. Unit tests cover SQL rendering only.

---

## 9. Security and privacy

### 9.1 Threats and controls

| Threat                                                             | Control                                                                                                        |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Prompt injection through user text, retrieved docs, or tool output | Retrieved/tool text is delimited data; tool authority is enforced outside the prompt; output schemas validate. |
| Tool privilege escalation                                          | Tools run inside ambient auth and tenant scope; ability re-check per call; deny → tool error.                  |
| Cross-tenant memory or RAG leakage                                 | Tenant column plus mandatory scope in every store query; missing tenant fails closed; tests assert isolation.  |
| Secret exfiltration through prompts/logs                           | Config holds env references; redaction; content logging off by default.                                        |
| Approval spoofing or replay                                        | Server-side approval row, input hash, expiry, decided_by; client sends only id + decision.                     |
| Cost abuse / runaway loops                                         | `maxSteps`, per-run budget, per-tenant rate limit, abort.                                                      |
| PII retention                                                      | Configurable retention, prune command, no content in events, opt-in logging.                                   |
| Model output rendered as HTML                                      | UI escapes by default; markdown sanitizes raw HTML.                                                            |
| Unauthorized REST access to AI tables                              | No app model registration, no automatic REST endpoints.                                                        |
| Provider data handling                                             | Base URL is configurable; docs state what leaves the app; no content logs.                                     |
| Malicious tool input                                               | Standard Schema validation before execution; parameterized SQL in data.                                        |
| Denial of service via huge prompts                                 | Token budget, context overflow error, request size limits from HTTP.                                           |
| Code execution by the model                                        | Out of scope; sandbox deferred. Tools are developer-authored.                                                  |

### 9.2 Authority model

The model is an untrusted planner. It can only cause side effects through tools
the developer registered. Each tool is an ordinary authorized backend
operation:

```text
model tool call
  → schema validation
  → ability check (ambient auth)
  → approval policy
  → handler in ambient auth + tenant ALS
  → result logged as metadata
```

There is no "agent" principal with elevated rights. If a user cannot perform an
action in the UI, an agent acting for that user cannot perform it either.

### 9.3 Secrets

- `src/config/ai.ts` stores env references, never keys.
- `checkEnvRefs` validates references at boot.
- Provider headers that carry secrets are resolved at install time and never
  serialized into logs or error details.
- Error messages from providers are redacted before they reach a client.

### 9.4 Audit

Approvals and tool calls are audit records. Events carry metadata only. The
Panel approvals inbox reads the same records and shows the tool name, input
summary, requester, decision, and reason. Input content is subject to the same
retention policy as messages.

---

## 10. Integration seams

| Package              | Seam                         | Detail                                                                           |
| -------------------- | ---------------------------- | -------------------------------------------------------------------------------- |
| `@kwivajs/core`      | `UnitKind`/`DEFAULT_FOLDERS` | Add `agents: "src/app/ai/agents"`.                                               |
| `@kwivajs/core`      | Config                       | `AiConfig` validated by `validateAiConfig` from `/server`.                       |
| `@kwivajs/core`      | Standard Schema              | Agent input/output and tool input.                                               |
| `@kwivajs/core`      | Context/logger               | Ambient auth/tenant; `scope: "ai"` logs.                                         |
| `@kwivajs/data`      | Repository/query             | Memory and vector stores use the public repository/query facade.                 |
| `@kwivajs/data`      | Migrations                   | AI migration sets merged by the CLI.                                             |
| `@kwivajs/data`      | pgvector                     | New extension/vector column/query helpers.                                       |
| `@kwivajs/data`      | FTS                          | Hybrid retrieval uses the existing search expression.                            |
| `@kwivajs/mcp`       | Tool catalog                 | `mcpTools`, `visibility`, `listMcpTools`, `resolveMcpTool`.                      |
| `@kwivajs/mcp`       | Execution                    | Authorized invocation path, ability check, ALS context.                          |
| `@kwivajs/jobs`      | Queue                        | `AgentQueueDriver` adapter; `agent.queue()` dispatches a job.                    |
| `@kwivajs/workflows` | Durability                   | `agentStep` and `approvalStep`; `sendWorkflowSignal` resumes.                    |
| `@kwivajs/events`    | Lifecycle                    | AI event names and payloads on the existing bus.                                 |
| `@kwivajs/http`      | Transport                    | `streamAgent` returns SSE; WS broadcast for agent events.                        |
| `@kwivajs/auth`      | Authority                    | Abilities, gates, ambient scope.                                                 |
| `@kwivajs/storage`   | RAG sources                  | Read documents from disks; citations reference keys, not credentials.            |
| `@kwivajs/client`    | Browser connection           | Structural WS connection contract for `useChat`.                                 |
| `@kwivajs/panel`     | UI                           | Approvals inbox, agent playground, usage/cost dashboard.                         |
| `@kwivajs/testing`   | Test harness                 | `applyConfigSections`, `fakeAi` re-export, DB lifecycle.                         |
| `@kwivajs/cli`       | Tooling                      | `make:agent`, `ai:eval`, `ai:prune`, `doctor`, config scaffold, migration merge. |
| `@kwivajs/cloud`     | Builder                      | Consumes `/providers` and `/eval`; no builder contracts here.                    |

---

## 11. CLI

| Command                                     | Behavior                                                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `kwiva make:agent <Name>`                   | Writes `src/app/ai/agents/<kebab>.ts` with `export const <Name>Agent = defineAgent({...})`; refuses overwrite. |
| `kwiva ai:eval [file] [--json] [--check]`   | Runs eval cases; writes a report; `--check` enforces the pass threshold.                                       |
| `kwiva ai:prune [--days N] [--dry-run]`     | Prunes conversations, runs, tool calls, usage; keeps pending approvals.                                        |
| `kwiva ai:chat <Agent> [--conversation id]` | Optional local REPL for manual testing; no secrets in logs.                                                    |
| `kwiva doctor`                              | Validates AI config, env references, vector capability, provider drivers, and pending approval counts.         |
| `kwiva migrate`                             | Includes AI migrations when enabled.                                                                           |

`make:agent` uses the existing `planConstruct`/`writeConstruct` helpers and
`MAKE_TARGETS`:

```ts
agent: { folder: "src/app/ai/agents", extension: "ts", suffix: "Agent" },
```

The scaffold (`kwiva create`) adds an `src/config/ai.ts` stub with
`enabled: false` and no providers, so a new app boots without AI until
configured.

---

## 12. Observability

- **Logs:** `{ scope: "ai", runId, agent, provider, model, step, durationMs, usage, cost, tool, outcome }`.
  No prompt or completion text unless `logging.content` is true, and then only
  through the redactor.
- **Events:** section 7.9.
- **Metrics:** run count, error rate by code/provider, p50/p95 latency, tokens
  in/out, cost, tool calls by name/outcome, approval wait time, RAG hit rate.
- **Traces:** AI SDK telemetry spans (model call, tool call) exported through
  the OTel pipeline when configured; span attributes exclude content.
- **Usage table:** durable per-call records for dashboards and billing.
- **Panel:** usage/cost dashboard, recent runs, failed runs, approvals inbox.

---

## 13. Testing and evals

### 13.1 Test layers

| Layer                   | What it proves                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit                    | Config validation, model resolution, error mapping, chunking, prompt assembly, redaction, cost math, stream-part adaptation.                                 |
| Contract                | Public types don't reference engine types; barrel snapshot unchanged except intentional additions.                                                           |
| Integration (`withApp`) | Agent run with fake provider; memory roundtrip; MCP tool call with auth; approval suspend/resume; SSE parts; tenant isolation; RAG over a fake vector store. |
| Type tests              | `defineAgent` infers input/output; `mcpTools` names are typed; `Ai.object` infers the output type.                                                           |
| Security                | Injection corpus; cross-tenant retrieval; approval replay; secret redaction; tool denial.                                                                    |
| Evals                   | Golden support cases with deterministic graders; regression report.                                                                                          |
| Gates                   | Engine imports, graph, barrel surface, size budget, folder convention.                                                                                       |

### 13.2 Fakes

- Fake provider driver records `{ model, messages, tools, options }` and returns
  queued responses.
- `fakeAi` / `fakeAgent` / `preventStrayAi` / `resetAi`.
- `fakeVectorStore` for RAG unit tests.
- `fakeQueue` and event fakes from the existing packages.
- No test calls a real provider. Optional live evals are explicit and
  env-gated.

### 13.3 Eval gate

`kwiva ai:eval --check` runs in CI for the framework's own golden cases. Apps
opt into the same command. Thresholds live in `src/config/ai.ts` `eval` or the
eval file. Model, prompt, or provider changes require a fresh report.

---

## 14. Documentation updates

| File                                                    | Change                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `docs/features/ai.md`                                   | This plan (authoritative).                                                      |
| `docs/features/ai-builder.md`                           | Boundary note: builder stays in `@kwivajs/cloud`; `@kwivajs/ai` is the app SDK. |
| `docs/framework/06-package-map.md`                      | Add `@kwivajs/ai` with subpaths and graph edges; update line 408.               |
| `docs/framework/07-feature-catalog.md`                  | Add `defineAgent` + `make:agent`; note tools stay `defineMcpTool`.              |
| `docs/framework/project-structure.md`                   | Add `src/app/ai/agents/`, `src/config/ai.ts`, `src/app/ai/evals/`.              |
| `docs/framework/cli-reference.md`                       | Add `make:agent`, `ai:eval`, `ai:prune`, `ai:chat`, doctor checks.              |
| `docs/framework/11-server.md`                           | Add the AI streaming route pattern and WS events.                               |
| `docs/framework/api-reference.md`                       | Regenerated via `bun run api:reference`.                                        |
| `docs/framework/adr/ADR-0021-mcp-v2-engine.md`          | Amendment (AI ADR 1).                                                           |
| `docs/framework/adr/ADR-0025-adr-numbering-registry.md` | Reserve ADR-0142–ADR-0151.                                                      |
| `docs/framework/adr/ADR-0142..0151-*.md`                | New AI ADRs.                                                                    |
| `docs/framework/README.md`                              | ADR block summary.                                                              |
| `README.md`                                             | Package list.                                                                   |
| `packages/ai/README.md`                                 | Usage and subpaths.                                                             |
| `.changeset/*.md`                                       | Changeset for each package touched.                                             |

---

## 15. Implementation waves

Each wave is independently shippable and ends with the batch gate:

```bash
bun run typecheck && bun test && bun test test/functionality/ --path-ignore-patterns="archive" && bun run lint
```

### Wave A0 — Foundations, ADRs, and package scaffold

**Depends on:** nothing. **Produces:** an empty but valid `@kwivajs/ai` package,
the ADR block, config/contract skeletons, and gate entries.

- [ ] Amend `docs/framework/adr/ADR-0021-mcp-v2-engine.md` with the explicit-call amendment.
- [ ] Amend `docs/framework/adr/ADR-0025-adr-numbering-registry.md` to reserve ADR-0142–ADR-0151 for `docs/features/ai.md`.
- [ ] Write the AI ADRs (0142–0151) with Decision/Consequences sections.
- [ ] Create `packages/ai/package.json` with subpath exports, `@kwivajs/core` and `@kwivajs/data` deps, and peer metadata for React.
- [ ] Create `packages/ai/tsconfig.json`, `README.md`, and `src/index.ts`.
- [ ] Create every domain folder with an `index.ts` barrel (section 5.1).
- [ ] Add `contract/` types: messages, results, usage, errors, models.
- [ ] Add `AiConfig` and `validateAiConfig` in `config/`.
- [ ] Add `agents` to `UnitKind` and `DEFAULT_FOLDERS` in `packages/core/src/app/discover.ts`.
- [ ] Add `agent` to `MakeKind` and `MAKE_TARGETS` in `packages/cli/src/make/registry.ts`.
- [ ] Add the `src/config/ai.ts` scaffold stub in `packages/cli/src/commands/scaffold-files.ts`.
- [ ] Wire `validateAiConfig` into `applyConfigSections` in `packages/testing/src/boot/config-sections.ts`.
- [ ] Add engine-seal entries for `ai`/`@ai-sdk/*` and the `react` owner.
- [ ] Update `test/functionality/graph.test.ts` expectations.
- [ ] Update `test/functionality/barrel-surface.snapshot.json` with the new exports.
- [ ] Add a changeset.
- [ ] Gate.

### Wave A1 — Provider core and the `Ai` facade

**Depends on:** A0. **Produces:** working text/object/stream/embed calls with one
provider driver and offline tests.

- [ ] Implement `provider/registry.ts`, `provider/driver.ts`, `provider/resolve.ts`.
- [ ] Add `src/providers/ai-sdk.ts` as the only `ai` import.
- [ ] Add `src/providers/openai-compatible.ts` using `@ai-sdk/openai-compatible`.
- [ ] Implement `installAi(config)` and `getAiRuntime()`/`resetAi()` in `/server`.
- [ ] Implement `Ai.text`, `Ai.object`, `Ai.stream`, `Ai.embed`.
- [ ] Add Standard Schema input/output validation via core helpers.
- [ ] Add usage extraction and cost calculation.
- [ ] Add error normalization to `AiError`/`KwivaError`.
- [ ] Add retries, timeout, abort, and failover.
- [ ] Add the fake provider driver and `fakeAi()` in `/testing`.
- [ ] Unit tests: config, resolution, errors, cost, retries, stream adaptation.
- [ ] Integration test: `withApp` + `Ai.text` with the fake driver.
- [ ] Gate.

### Wave A2 — `defineAgent`, MCP tools, streaming, client

**Depends on:** A1. **Produces:** the first app-facing construct and an
end-to-end chat path.

- [ ] Implement `defineAgent`, `bindName`, registry, and agent discovery wiring in `defineApp`.
- [ ] Add `make:agent` template and tests.
- [ ] Implement `mcpTools`/`mcpTool` in `/mcp` using the MCP registry.
- [ ] Add `visibility` to `DefineMcpToolOptions` and `listMcpTools`/`resolveMcpTool` to `@kwivajs/mcp`.
- [ ] Implement the tool loop with ability checks, approval policy (auto/user), parallel calls, and abort.
- [ ] Implement `stream/parts.ts`, `stream/sse.ts`, `stream/events.ts`.
- [ ] Implement `streamAgent` in `/server` returning SSE and broadcasting WS events.
- [ ] Implement `useChat`/`useCompletion`/`useObject` in `/client` over `@ai-sdk/react`.
- [ ] Add Panel-ready approval request parts.
- [ ] Tests: agent inference, tool auth denial, tool success, streaming parts, client hook types.
- [ ] Gate.

### Wave A3 — Memory, framework tables, usage, queue

**Depends on:** A2. **Produces:** persisted conversations and queued runs.

- [ ] Implement `MemoryStore` and `DatabaseMemoryStore`.
- [ ] Add the memory migration set and table descriptors in `models/`.
- [ ] Merge AI migrations in `packages/cli/src/commands/app.ts` `loadMigrations`.
- [ ] Implement conversation history load, append, and compaction.
- [ ] Add `kwiva_ai_runs` and `kwiva_ai_usage` writes to every agent run.
- [ ] Implement tenant/user scoping with fail-closed checks.
- [ ] Implement `kwiva ai:prune`.
- [ ] Implement the `/jobs` queue driver and `agent.queue()`.
- [ ] Emit AI lifecycle events through `@kwivajs/events`.
- [ ] Add per-run budgets and per-tenant rate limits.
- [ ] Tests: memory roundtrip, compaction, tenant isolation, pruning, queued run.
- [ ] Gate.

### Wave A4 — Approvals and durable HITL

**Depends on:** A3. **Produces:** approval suspend/resume, Panel inbox, workflow runs.

- [ ] Add `kwiva_ai_approvals` migration and store.
- [ ] Implement approval policy `"policy"` via `@kwivajs/auth`.
- [ ] Persist approval requests with input hash and expiry.
- [ ] Implement `agent.resume()`.
- [ ] Implement `/workflows` `agentStep` and `approvalStep` using `sendWorkflowSignal`.
- [ ] Add Panel approvals inbox resource/page and actions (approve, deny, reason).
- [ ] Add audit events for decisions.
- [ ] Tests: suspend, resume, deny, expired approval, changed input rejected, workflow resume.
- [ ] Gate.

### Wave A5 — pgvector in data and RAG

**Depends on:** A3 (memory) and the data capability work. **Produces:** vector
storage and a working knowledge base.

- [ ] Add `db.extension` and `db.vector` migration ops to `@kwivajs/data`.
- [ ] Add the additive `vector` model field type and serialization.
- [ ] Add `whereVectorSimilarTo`, `orderByVectorDistance`, `selectVectorDistance`.
- [ ] Add the `vector` capability probe and error.
- [ ] Add SQL-rendering tests and a Postgres integration test (skip when unavailable).
- [ ] Add `kwiva_ai_documents` and `kwiva_ai_chunks` migrations (AI vector set).
- [ ] Implement `VectorStore` and `PgVectorStore`.
- [ ] Implement chunkers, ingestion, retrieval, citations.
- [ ] Implement hybrid retrieval with Postgres FTS and RRF.
- [ ] Implement optional rerank.
- [ ] Add storage-backed document loaders (text/markdown/JSON).
- [ ] Tests: SQL rendering, fake store retrieval, pgvector retrieval when available, tenant filter, hybrid ranking.
- [ ] Evals: retrieval relevance cases.
- [ ] Gate.

### Wave A6 — Evals, observability, Panel dashboards

**Depends on:** A2–A5. **Produces:** the quality gate and operational visibility.

- [ ] Implement dataset loading, runner, graders, report, and baseline comparison in `/eval`.
- [ ] Add `kwiva ai:eval` and `--check`.
- [ ] Add OTel telemetry behind config.
- [ ] Add metrics derivation and a usage/cost dashboard in Panel.
- [ ] Add redaction tests and a content-logging audit.
- [ ] Add golden eval cases for support, RAG grounding, and tool trajectories.
- [ ] Wire the eval gate into CI for the framework.
- [ ] Gate.

### Wave A7 — Native providers and hardening

**Depends on:** A1–A6. **Produces:** provider breadth and production hardening.

- [ ] Add `@kwivajs/ai-anthropic`, `@kwivajs/ai-google`, `@kwivajs/ai-openai`, and `@kwivajs/ai-gateway` as config-selected adapter packages.
- [ ] Add capability matrices and unsupported-feature errors.
- [ ] Add image, audio, transcription, and rerank support where the driver allows.
- [ ] Harden failover, retries, timeout, and error redaction.
- [ ] Add the file-upload surface if the provider APIs justify it; otherwise document it as deferred.
- [ ] Run the security test corpus and fix findings.
- [ ] Update all docs and changesets.
- [ ] Gate.

### Deferred (explicitly not in this plan)

| Item                                                 | Reason                                                                       | Revisit        |
| ---------------------------------------------------- | ---------------------------------------------------------------------------- | -------------- |
| Channels (Slack, Discord, Telegram, WhatsApp, email) | The user deferred them; they need per-provider signature and tenant mapping. | After A6       |
| Sandbox / code execution                             | Security boundary is a separate project; no local exec in production.        | After channels |
| External vector stores (OpenAI, Qdrant, Pinecone)    | The `VectorStore` contract is ready; adapters are demand-driven.             | After A5       |
| PDF and binary document extraction                   | Needs a parser engine and seal.                                              | After A5       |
| AI Cloud Builder                                     | Lives in `@kwivajs/cloud`; not this package.                                 | Cloud plan     |
| Voice/realtime agents                                | Needs streaming audio and a different transport contract.                    | Later          |
| Fine-tuning management                               | Provider-specific and out of scope.                                          | Later          |

---

## 16. Risks and mitigations

| Risk                                                       | Impact                           | Mitigation                                                                     |
| ---------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------ |
| AI SDK API churn                                           | Breaks runtime                   | Pin a version; isolate every import in `providers/`; adapter tests.            |
| pgvector unavailable (PGLite, managed plan)                | RAG tests fail or feature absent | Capability probe; typed error; fake store for tests; Postgres integration job. |
| Vector dimension > 2,000                                   | No index, slow search            | Config warning; exact scan allowed; `halfvec` later.                           |
| Framework tables vs app ownership                          | Coupling, data loss              | Namespaced, prunable, overridable store; no auto REST; documented retention.   |
| Cost runaway                                               | Surprise bills                   | Budgets, rate limits, usage records, abort.                                    |
| Prompt injection                                           | Bad actions                      | Tool authority outside the prompt; approvals; schemas; tenant scope.           |
| Approval race or replay                                    | Unauthorized action              | Input hash, expiry, server-side record, single-use decision.                   |
| Streaming incompatibility between AI SDK UI and Elysia/Bun | Broken chat                      | Kwiva-owned part union; adapter tests; SSE response helper.                    |
| React peer in `/client`                                    | Install friction                 | Peer-only, isolated subpath; no React in root.                                 |
| MCP registry not enumerable                                | Tool bridge blocked              | Add `listMcpTools`/`resolveMcpTool` in A2.                                     |
| Builder scope creeps back                                  | Mega-package                     | Hard boundary in ADR-0143; no builder contracts in ai.                         |
| Engine type leaks through a barrel                         | Gate failure / API coupling      | Kwiva-owned contracts; contract test; engine-imports gate.                     |
| Eval flakiness                                             | False regressions                | Deterministic graders first; judge calibration; baseline reports.              |
| Panel dependency timing                                    | HITL UI delayed                  | Approval API works headless; Panel inbox is additive.                          |
| Duplicate framework/server/queue layers                    | Maintenance burden               | Use Kwiva primitives; no Mastra/Eve engines.                                   |

---

## 17. Open questions and defaults

These are the remaining details where a default is proposed; they do not block
A0.

1. **Default provider.** OpenAI-compatible first. Rationale: one driver covers
   OpenAI, Groq, Mistral, DeepSeek, xAI, OpenRouter, Ollama, vLLM, LM Studio,
   Together, and Fireworks.
2. **Default embedding model/dimension.** `text-embedding-3-small` at 1536 for
   docs and tests; configurable.
3. **Pricing source.** A static `pricing` config map in v1; a provider-backed
   price list later.
4. **Facade shape.** `Ai.text()` namespace plus named function exports
   (`generateText`) for tree-shaking. Both delegate to the same runtime.
5. **Client hooks.** Start with AI SDK UI's `useChat`/`useCompletion`/`useObject`
   behind Kwiva contracts; revisit if the WS event model needs a custom hook.
6. **Panel playground timing.** A4 approvals inbox; A6 usage dashboard; a chat
   playground after A6.
7. **Migration delivery.** CLI merge (section 8.2) is the default; an app-level
   import is the fallback if the CLI merge is too invasive.
8. **Content logging.** Off by default. A redacted debug mode is opt-in via
   `logging.content: true`.
9. **Channels and sandbox.** Deferred by decision.
10. **Builder dependency.** `@kwivajs/cloud` may import `@kwivajs/ai/providers` and
    `@kwivajs/ai/eval`; it must not import `/server` memory or agent runtime
    unless the builder actually runs agents.

---

## 18. Definition of done

- [ ] ADR-0021 is amended and the new AI ADR block is accepted.
- [ ] `@kwivajs/ai` exists with the subpaths in section 5.2 and every domain folder has an `index.ts`.
- [ ] `defineAgent` ships with `make:agent` and is discovered from `src/app/ai/agents/`.
- [ ] `src/config/ai.ts` is validated at boot; unknown drivers are rejected.
- [ ] At least one provider driver works end to end, with failover.
- [ ] MCP tools are callable by agents with the same authority checks as `/mcp`.
- [ ] Conversations, messages, runs, tool calls, approvals, and usage persist in `kwiva_ai_*` tables.
- [ ] AI migrations are applied through the existing ledger.
- [ ] pgvector support exists in `@kwivajs/data` and RAG works when the extension is available.
- [ ] Approvals suspend and resume a run, including through a workflow.
- [ ] SSE tokens and WS agent events stream to the client hooks.
- [ ] `fakeAi` keeps unit and integration tests offline.
- [ ] Evals run with `kwiva ai:eval --check`.
- [ ] Tenant isolation, tool denial, approval replay, and secret redaction have tests.
- [ ] No `ai`, `@ai-sdk/*`, or provider SDK import exists outside the sealed provider folder.
- [ ] `bun run ci` passes.
- [ ] Documentation and changesets are updated.
- [ ] No AI Cloud Builder contract lives in `@kwivajs/ai`.
