// @kwiva/mcp — MCP v2 tools derived from models and controllers.
// Governing ADR: ADR-0021 (engine `@modelcontextprotocol/server` sealed in
// `mcp/mcp-adapter.ts`; no engine type is exported from this package).

export * from "./contract";
export * from "./config";
export * from "./tool";
export * from "./generation";
export { createMcpFetch } from "./mcp";
export { createMcpServerHandler } from "./server/create-mcp-fetch";
export { mountMcpController } from "./server/mount-controller";
export type { MountMcpControllerOptions } from "./server/mount-controller";
export type {
  McpRequestScope,
  McpScopeResolver,
  McpServerOptions,
  ToolExecutionArgs,
} from "./server/factory";
