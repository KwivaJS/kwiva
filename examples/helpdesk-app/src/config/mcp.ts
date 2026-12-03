import { defineConfig, env } from "@kwiva/core";

// `mcp` — owned by @kwiva/mcp (McpConfig). HTTP transports require session or
// bearer auth; "none" is stdio-only. MCP_* overrides apply on top.
const E = env();

export default defineConfig({
  /** Mount the MCP HTTP route at boot. */
  enabled: E.MCP_ENABLED !== "false",
  /** Route path (must start with "/"). */
  route: E.MCP_ROUTE || "/mcp",
  /** "streamable" HTTP or "stdio". */
  transport: E.MCP_TRANSPORT || "streamable",
  /** "session" | "bearer" for HTTP; "none" only with stdio. */
  auth: E.MCP_AUTH || "session",
  /** Models exposed as MCP resources/tools. */
  models: ["Ticket", "Comment", "Tag"],
  /** Controllers whose auto-routes become tools (empty = discovered set). */
  controllers: [],
  /** Refuse write tools when true. */
  readOnly: E.MCP_READ_ONLY === "true",
  /** Scope labels advertised to clients. */
  scopes: ["tickets.read", "tickets.create"],
  /** Require a resolved tenant for every tool call. */
  requireTenant: E.MCP_REQUIRE_TENANT !== "false",
});
