---
title: ADR-0021 — MCP v2 engine sealed in @kwivajs/mcp
status: Accepted
date: 2026-11-06
scope: @kwivajs/mcp
---

# ADR-0021 — MCP v2 engine sealed in @kwivajs/mcp

## Context

The archive planned `@kwivajs/mcp` (tools derived from the same model IR as
REST/OpenAPI) but nothing landed. Model Context Protocol is the current
standard for agent/tool discovery, and exposing models to agents reuses the
same validation and authorization already built for HTTP routes.

The `@modelcontextprotocol/server` package (v2, stable 2026-07-27) replaces
the v1 monolith; it is the right engine.

## Decision

### D1 — Engine: `@modelcontextprotocol/server` v2, sealed

- Only `packages/mcp/src/mcp/mcp-adapter.ts` imports `@modelcontextprotocol/*`.
- Pin `^2`. v1 is not installed anywhere.
- `createMcpHandler(factory)` is used (per-request, stateless); `registerTool`
  only. `responseMode` is config-driven (`mcp.responseMode`): `"auto"` by
  default (SSE only when the exchange needs it, so mid-call notifications are
  preserved), `"sse"` to always stream, and `"json"` as an explicit opt-in for
  clients that cannot stream (it drops mid-call notifications; subscription
  streams are still served over SSE).

### D2 — Transports

- **HTTP (Streamable)** — mounted at `src/config/mcp.ts` `route` (default
  `/mcp`), inside the normal request pipeline: request/auth, rate limit,
  policy, tenant. `GET`/`HEAD` → 405 tool problem response per spec.
- **stdio** — `kwiva mcp` runs a local child process (Claude Desktop /
  dev tools). `auth: "none"` is accepted only here; the HTTP mount rejects it
  (`401` with a `kwiva doctor` hint).

### D3 — Tool generation (models + controllers)

- Per opted-in model: `{model}_list`, `{model}_get`, `{model}_create`,
  `{model}_update`, `{model}_delete` mapped to the same REST handlers — same
  validators, same ability map, same 404 masking, same tenant scope.
- Controller actions become tools with exact typed signatures:
  `{controller}_{action}` (`reports_summary`).
- Tool **name** derived from model const name lower-snake (`invoices`);
  `{model}` prefix is reserved.
- `readOnly: true` in config → `list`/`get` only (mutation tools absent from
  `tools/list`).
- Opt-in via `mcp.models` / `mcp.controllers` lists; everything else hidden.
  `routes: false` models are excluded regardless of config.
- `inputSchema` derived from the model's Standard Schema→JSON Schema conversion
  already used by OpenAPI; field `description`s flow into `inputSchema`
  properties.

### D4 — Authorization (never a bypass)

- MCP tools run **inside the ambient auth + tenant scope** (`runWithAuth`),
  re-entered per request.
- Ability check `{resource}.{action}` for every tool call; denial →
  `isError: true` with `FORBIDDEN`, never a 500.
- Cross-tenant is impossible both by scope injection and by explicit
  `ctx.tenant` refusal when absent or mismatched (fails closed).
- Rate limiter (`@kwivajs/auth` fixed-window) applies; `429` tool error.

### D5 — Validation errors → tool errors

- Route contract schema failures map to `{ isError: true, content: [text] }`
  with the framework `fields` payload stringified for agents.

### D6 — `defineMcpTool` for custom, app-defined tools

```ts
const DraftInvoiceEmailTool = defineMcpTool({
  description: "Draft a collection email",
  input: v.object({ invoiceId: v.string() }),
  ability: "invoices.read",
  handler: async ({ input, session }) => { … },
});
```

- Discovered from `src/app/mcp/tools/` (ADR-0013 additive folders) and from
  explicit `tools: [...]` arrays.
- Name suffix convention: **`Tool`**.
- The handler receives the ambient `RequestContext` internally via ALS —
  signature stays minimal for agents.

### D7 — Audit & hygiene

- Every `tools/call` emits `mcp.tool` (event, tool, principal, elapsed,
  outcome) through evlog and (when present) the OTel pipeline.
- Tool payloads are **not** logged (PII-safe); only metadata.
- Bearer tokens are never persisted; validation uses the existing
  `createRateLimiter` buckets.
- Divide by whether the OTel implementation lands: audit hook is required in
  the tool envelope regardless.

### D8 — Agent-side docs (generated)

`kwiva mcp:print-config` prints the client JSON for Claude Desktop/Cursor.
Not committed to agent configs without review.

## Consequences

- No LLM or sampling inside the framework; tools are deterministic backend
  operations only — the app supplies the model.
- `docs/framework/11-server.md` gains `#mcp` section; `kwiva doctor` reports
  tool discovery counts.
- MCP read surface is additive over published routes; disabling `mcp` in
  config removes `/mcp` entirely.

**Related**: ADR-0009, ADR-0011, ADR-0013, ADR-0015, ADR-0020 (search tool),
archive `platform/05-ai-mcp.md`.
