// @kwiva/mcp — MCP v2 tools derived from models and controllers.
// Governing ADR: ADR-0021 (engine `@modelcontextprotocol/server` sealed in
// `mcp/mcp-adapter.ts`; no engine type is exported from this package).

export * from "./contract";
export * from "./config";
export * from "./tool";
export * from "./generation";
export { createMcpFetch } from "./mcp";
