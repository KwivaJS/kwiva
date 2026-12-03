import { defineConfig, env } from "@kwiva/core";

// `mcp` — owned by @kwiva/mcp (McpConfig). HTTP transports require session or
// bearer auth; "none" is stdio-only. MCP_* overrides apply on top.
export default defineConfig({
  /** Mount the MCP HTTP route at boot. */
  enabled: env("MCP_ENABLED", true),
  /** Route path (must start with "/"). */
  route: env("MCP_ROUTE", "/mcp"),
  /** "streamable" HTTP or "stdio". */
  transport: env("MCP_TRANSPORT", "streamable"),
  /** "session" | "bearer" for HTTP; "none" only with stdio. */
  auth: env("MCP_AUTH", "session"),
  /** Models exposed as MCP resources/tools. */
  models: ["Ticket", "Comment", "Tag"],
  /** Controllers whose auto-routes become tools (empty = discovered set). */
  controllers: [],
  /** Refuse write tools when true. */
  readOnly: env("MCP_READ_ONLY", false),
  /** Scope labels advertised to clients. */
  scopes: ["tickets.read", "tickets.create"],
  /** Require a resolved tenant for every tool call. */
  requireTenant: env("MCP_REQUIRE_TENANT", true),
});
