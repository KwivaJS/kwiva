import { defineConfig } from "@kwiva/core";

// `mcp` — owned by @kwiva/mcp (McpConfig). Plain section, not a factory.
// HTTP transports require a session or bearer auth; "none" is stdio-only.
// MCP_* overrides apply per field.
export default defineConfig({
  /** Mount the MCP HTTP route at boot. */
  enabled: true,
  /** Route path (must start with "/"). */
  route: "/mcp",
  /** "streamable" HTTP or "stdio" transport. */
  transport: "streamable",
  /** "session" | "bearer" for HTTP; "none" only with stdio. */
  auth: "session",
  /** Models exposed as MCP resources/tools. */
  models: ["Ticket", "Comment", "Tag"],
  /** Controllers whose auto-routes become tools (empty = discovered set). */
  controllers: [],
  /** Refuse write tools when true. */
  readOnly: false,
  /** OAuth-style scope labels advertised to clients. */
  scopes: ["tickets.read", "tickets.create"],
  /** Require a resolved tenant for every tool call. */
  requireTenant: true,
});
