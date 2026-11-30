// `defineMcpTool` — app-facing factory for custom agent tools (ADR-0021 D6).
//
// The const name is the tool identity, bound at discovery time the same way
// models are bound via their `bindName` seam. The registered name is the const
// name plus the `Tool` suffix convention (e.g. `DraftInvoiceEmailTool`).

import type {
  DefineMcpToolOptions,
  McpInput,
  McpTool,
} from "../contract/types";

/** Suffix applied to a bound const name to form the MCP tool name. */
export const MCP_TOOL_SUFFIX = "Tool" as const;

function emptyInput(): McpInput {
  return {};
}

/** Declare a custom MCP tool. Bind its name via `registerMcpTool`. */
export function defineMcpTool(options: DefineMcpToolOptions): McpTool {
  let boundName: string | undefined = options.name;
  let sealed = false;
  const tool: McpTool = {
    description: options.description,
    input: options.input ?? emptyInput(),
    ability: options.ability,
    handler: options.handler,
    get name(): string | undefined {
      return boundName;
    },
    bindName(name: string): void {
      if (boundName !== undefined && boundName !== name) {
        throw new Error(
          `MCP tool already bound as "${boundName}" — cannot rebind to "${name}"`
        );
      }
      if (sealed) {
        throw new Error(`MCP tool "${boundName}" is frozen — cannot rebind`);
      }
      boundName = name;
      sealed = true;
    },
  };
  return tool;
}

/** Bind a discovered const name (with the `Tool` suffix) to a declared tool. */
export function registerMcpTool(name: string, tool: McpTool): McpTool {
  const suffixed = name.endsWith(MCP_TOOL_SUFFIX)
    ? name
    : `${name}${MCP_TOOL_SUFFIX}`;
  tool.bindName(suffixed);
  return tool;
}

/** The registered name of a tool, or throw when it was never bound. */
export function toolName(tool: McpTool): string {
  if (tool.name === undefined) {
    throw new Error(
      "MCP tool has no name — bind it with registerMcpTool() or pass `name` to defineMcpTool()"
    );
  }
  return tool.name;
}

const frozenTools = new WeakSet<McpTool>();

/** Bind and freeze a tool so its name, schema and handler cannot change. */
export function freezeMcpTool(tool: McpTool): McpTool {
  if (!frozenTools.has(tool)) {
    tool.bindName(toolName(tool));
    frozenTools.add(tool);
  }
  return Object.freeze(tool);
}

/**
 * Register a set of tools atomically: duplicate names are rejected and each
 * tool is frozen once bound. Existing `defineMcpTool` behavior is unchanged.
 */
export function registerMcpTools(tools: readonly McpTool[]): McpTool[] {
  const seen = new Map<string, McpTool>();
  for (const tool of tools) {
    const name = toolName(tool);
    const previous = seen.get(name);
    if (previous !== undefined && previous !== tool) {
      throw new Error(`duplicate MCP tool name "${name}"`);
    }
    seen.set(name, tool);
    freezeMcpTool(tool);
  }
  return [...tools];
}
