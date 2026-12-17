# @kwivajs/mcp

Model Context Protocol for Kwiva: expose models, controllers and custom tools
to AI agents over MCP, with the same auth, tenant and validation rules as HTTP.

The MCP engine is sealed inside this package. Application code imports
`@kwivajs/mcp` and `@kwivajs/mcp/server` only.

## Install

```bash
bun add @kwivajs/mcp
```

## Quick start

Const names end with `Tool`:

```ts
import { defineMcpTool } from "@kwivajs/mcp";

export const DraftInvoiceEmailTool = defineMcpTool({
  description: "Draft a collection email",
  input: { invoiceId: { type: "string", required: true } },
  ability: "invoices.read",
  handler: async ({ input, session }) => draftEmail(input.invoiceId, session),
});
```

Tools are discovered from `src/app/mcp/tools/` (or passed in an explicit
`tools` array) and bound with their const name.

## Generated tools

Opt models and controllers into the MCP surface through configuration:

```ts
// src/config/mcp.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  enabled: true,
  route: "/mcp",
  auth: "session",
  models: ["Post", "Comment"],
  controllers: ["PostsController"],
  readOnly: false,
  requireTenant: true,
});
```

`readOnly: true` keeps only `list` and `get`.

## Server and stdio

```ts
import { createMcpServerHandler } from "@kwivajs/mcp/server";

const handler = createMcpServerHandler({ tools });
```

`kwiva mcp` serves the same tools over stdio; `kwiva mcp:print-config` prints
an agent-side client configuration.

## What you get

- `defineMcpTool` — a custom agent tool with a description, Standard Schema
  input, optional ability and handler.
- Generated tools: `{model}_list/_get/_create/_update/_delete` and
  `{controller}_{action}` for opted-in models and controllers.
- The `@kwivajs/mcp/server` subpath: `createMcpServer`,
  `createMcpServerHandler`, `runStdio`, `executeToolCall`, JSON Schema
  conversion and tool-result helpers.
- HTTP mounting through `McpConfig.route` (default `/mcp`), plus stdio for
  `kwiva mcp`.
- Auth and tenancy: every call re-enters the ambient auth/tenant scope, checks
  `{resource}.{action}` abilities, and returns `{ isError: true }` results
  instead of HTTP 500s.

## Configuration

`McpConfig` fields: `enabled`, `route`, `transport` (`streamable` | `stdio`),
`auth` (`session` | `bearer` | `none`), `models`, `controllers`, `readOnly`,
`scopes`, `requireTenant`, `resolveScope` and `responseMode`.

`responseMode` is `auto` (default), `sse` or `json`. `auto` lets the HTTP
transport upgrade to a streaming response only when an exchange needs it, so
mid-call notifications are preserved; `json` is an explicit opt-in that drops
them. A `resolveScope` function in config satisfies the authenticated-HTTP
requirement, with the `defineApp` declaration taking precedence.

Config names abilities and env keys, never secrets.

## How it fits

`@kwivajs/mcp` depends on `@kwivajs/core`, `@kwivajs/http`, `@kwivajs/data` and
`@kwivajs/auth`. It reuses the app's route pipeline, model IR, session scope and
tenant context, and the CLI runs it over stdio.

Subpath export: `@kwivajs/mcp/server`.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [MCP tools and server](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/11-server.md#mcp)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivamcp--model-context-protocol)
