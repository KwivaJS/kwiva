// Uniform tool-provider contract (ADR-0021 D6/D7). Generated model and
// controller tools expose different names/executor seams; a `ToolProvider`
// gives discovery code one shape to depend on. Existing generator signatures
// stay untouched — their `McpTool[]` is adapted here.
//
// Invocation deliberately does not live here: tools must run through the
// server's execution envelope (rate limit, validation, ability, tenant,
// audit), so only `@kwivajs/mcp/server` may invoke them.

import type { McpTool } from "../contract/types";
import { registerMcpTools, toolName } from "./define-mcp-tool";
import { inputToJsonSchema } from "./input-to-json-schema";

/** What `listTools()` advertises for one tool. */
export interface ToolDescriptor {
  name: string;
  description: string | undefined;
  inputJsonSchema: Record<string, unknown>;
}

/** Naming-agnostic discovery view over a set of tools. */
export interface ToolProvider {
  listTools(): ToolDescriptor[];
}

/** A provider backed by Kwiva tools; exposes them for server-side flattening. */
export interface McpToolProvider extends ToolProvider {
  readonly tools: readonly McpTool[];
}

/**
 * Adapt generated or custom `McpTool`s into a single provider contract.
 * Names are validated for uniqueness and the tools are frozen on adaptation.
 */
export function toolProviderFromTools(
  tools: readonly McpTool[]
): McpToolProvider {
  const bound = registerMcpTools(tools);
  return {
    tools: bound,
    listTools() {
      return bound.map((tool) => ({
        name: toolName(tool),
        description: tool.description,
        inputJsonSchema: inputToJsonSchema(tool.input),
      }));
    },
  };
}
