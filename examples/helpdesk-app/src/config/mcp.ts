import { defineConfig, env } from "@kwivajs/core";

// `mcp` — owned by @kwivajs/mcp (McpConfig). HTTP transports require session or
// bearer auth; "none" is stdio-only. MCP_* overrides apply on top.
//
// The app mounts its own tools from `src/modules/desk/mcp/tools/`; generated
// model/controller tools stay off because they bypass the ticket services
// (and their tenant/event invariants).
export default defineConfig({
  /** Mount the MCP HTTP route at boot. */
  enabled: env("MCP_ENABLED", true),
  /** Route path (must start with "/"). */
  route: env("MCP_ROUTE", "/mcp"),
  /** "streamable" HTTP or "stdio". */
  transport: env("MCP_TRANSPORT", "streamable"),
  /** "session" | "bearer" for HTTP; "none" only with stdio. */
  auth: env("MCP_AUTH", "session"),
  /** Models exposed as generated MCP tools (empty: custom tools only). */
  models: [],
  /** Controllers whose auto-routes become tools (empty: custom tools only). */
  controllers: [],
  /** Refuse write tools when true (custom tools declare their own writes). */
  readOnly: env("MCP_READ_ONLY", false),
  /** Scope labels advertised to clients; enforcement is per-tool ability. */
  scopes: ["tickets.read", "tickets.assign", "tickets.update"],
  /** Require a resolved tenant for every tool call. */
  requireTenant: env("MCP_REQUIRE_TENANT", true),
});
