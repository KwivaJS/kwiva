// @kwiva/mcp — tool domain: defineMcpTool + input helpers.
export {
  MCP_TOOL_SUFFIX,
  defineMcpTool,
  freezeMcpTool,
  registerMcpTool,
  registerMcpTools,
  toolName,
} from "./define-mcp-tool";
export { toolProviderFromTools } from "./provider";
export type {
  McpToolProvider,
  ToolDescriptor,
  ToolInvocationContext,
  ToolProvider,
} from "./provider";
export { inputToJsonSchema, mapToJson } from "./input-to-json-schema";
export { validateToolInput } from "./validate";
export type {
  McpValidationFailure,
  McpValidationResult,
  McpValidationSuccess,
} from "./validate";
