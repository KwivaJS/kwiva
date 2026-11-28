// Uniform tool-provider contract (ADR-0021 D6/D7). Generated model and
// controller tools expose different names/executor seams; a `ToolProvider`
// gives discovery and invocation code one shape to depend on. Existing
// generator signatures stay untouched — their `McpTool[]` is adapted here.

import type { User } from "@kwiva/core";

import type { McpTool } from "../contract/types";
import { registerMcpTools, toolName } from "./define-mcp-tool";
import { inputToJsonSchema } from "./input-to-json-schema";

/** What `listTools()` advertises for one tool. */
export interface ToolDescriptor {
  name: string;
  description: string | undefined;
  inputJsonSchema: Record<string, unknown>;
}

/** Ambient context handed to `invoke` (the tool ALS scope is filled by the server). */
export interface ToolInvocationContext {
  session?: User | null;
}

/** Naming/executor-agnostic view over a set of tools. */
export interface ToolProvider {
  listTools(): ToolDescriptor[];
  invoke(
    name: string,
    input: Record<string, unknown>,
    ctx?: ToolInvocationContext
  ): Promise<unknown>;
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
    async invoke(name, input, ctx = {}) {
      const tool = bound.find((candidate) => toolName(candidate) === name);
      if (tool === undefined) throw new Error(`unknown MCP tool "${name}"`);
      return tool.handler({ input, session: ctx.session ?? null });
    },
  };
}
