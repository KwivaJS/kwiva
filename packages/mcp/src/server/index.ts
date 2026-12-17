// @kwivajs/mcp — server domain: HTTP handler + stdio transport.
// Governing ADR: ADR-0021 (engine sealed in ../mcp/mcp-adapter.ts).

export { createMcpServerHandler } from "./create-mcp-fetch";
export { mountMcpController } from "./mount-controller";
export type { MountMcpControllerOptions } from "./mount-controller";
export { runStdio } from "./stdio";
export type { RunStdioOptions } from "./stdio";
export {
  DEFAULT_RATE_WINDOW,
  executeToolCall,
  makeRegistrarFactory,
  makeTestRateLimiter,
} from "./factory";
export type {
  McpRequestScope,
  McpScopeResolver,
  McpServerOptions,
  ToolExecutionArgs,
} from "./factory";
export {
  normalizeHandlerResult,
  toolError,
  toolErrorFromException,
} from "./tool-results";

export type { McpHandler, McpStdioHandle } from "../contract/types";
