// @kwiva/mcp — tool domain: defineMcpTool + input helpers.
export {
  MCP_TOOL_SUFFIX,
  defineMcpTool,
  registerMcpTool,
  toolName,
} from "./define-mcp-tool";
export { inputToJsonSchema, mapToJson } from "./input-to-json-schema";
export { validateToolInput } from "./validate";
export type {
  McpValidationFailure,
  McpValidationResult,
  McpValidationSuccess,
} from "./validate";
