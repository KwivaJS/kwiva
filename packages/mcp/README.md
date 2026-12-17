# @kwivajs/mcp

Model Context Protocol for Kwiva: expose models, controllers and custom tools
to AI agents over MCP v2, with the same auth, tenant and validation rules as
HTTP.

The `@modelcontextprotocol/server` engine is sealed inside this package.
Application code imports `@kwivajs/mcp` and `@kwivajs/mcp/server` only.

## Install

```bash
bun add @kwivajs/mcp
```

## What it owns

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
- `McpConfig` / `validateMcpConfig` for `src/config/mcp.ts`.

## Usage

### Custom tool

**Const names end with `Tool`:**

```ts
import { defineMcpTool } from "@kwivajs/mcp";
import * as v from "valibot";

export const DraftInvoiceEmailTool = defineMcpTool({
  description: "Draft a collection email",
  input: v.object({ invoiceId: v.string() }),
  ability: "invoices.read",
  handler: async ({ input, session }) => draftEmail(input.invoiceId, session),
});
```

Tools are discovered from `src/app/mcp/tools/` (or passed in an explicit
`tools` array) and bound with their const name.

### Generated tools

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

### Server and stdio

```ts
import { createMcpServerHandler } from "@kwivajs/mcp/server";

const handler = createMcpServerHandler({ tools });
```

`kwiva mcp` serves the same tools over stdio; `kwiva mcp:print-config` prints
an agent-side client configuration.

## Configuration

`McpConfig` fields: `enabled`, `route`, `transport` (`streamable` | `stdio`),
`auth` (`session` | `bearer` | `none`), `models`, `controllers`, `readOnly`,
`scopes`, `requireTenant`. Config names abilities and env keys, never secrets.

## Main exports

`defineMcpTool`, `registerMcpTool`, `registerMcpTools`, `toolName`,
`toolError`, `toolErrorFromException`, `executeToolCall`, `generateModelTools`,
`generateControllerTools`, `mountMcpController`, `createMcpFetch`,
`createMcpServer`, `createMcpServerHandler`, `runStdio`, `inputToJsonSchema`,
`normalizeHandlerResult`, `validateToolInput`, `validateMcpConfig`,
`DEFAULT_MCP_CONFIG`, and their types.

Subpath export: `@kwivajs/mcp/server`.

## Documentation

- <https://kwiva.js.org>
- [MCP tools and server](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/11-server.md#mcp)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivamcp--model-context-protocol)
