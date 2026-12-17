import { v } from "@kwivajs/http";
import { defineMcpTool, type McpInput } from "@kwivajs/mcp";

import { toolResult, toolTenantId, toolTicketService } from "./result";

type SearchInput = {
  query: string;
  limit?: number;
};

function asInput(input: Record<string, unknown>): SearchInput {
  return {
    query: typeof input["query"] === "string" ? input["query"] : "",
    limit: typeof input["limit"] === "number" ? input["limit"] : undefined,
  };
}

// SearchTicketsTool — service-backed FTS for agents. The tenant comes from
// the MCP envelope (never a tool argument), and the ability is checked there.
export const SearchTicketsTool = defineMcpTool({
  name: "searchTicketsTool",
  description: "Search help-desk tickets by subject or body",
  ability: "tickets.read",
  input: v.object({
    query: v.pipe(v.string(), v.minLength(1)),
    limit: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(100))),
  }) as unknown as McpInput,
  handler: async ({ input, session }) => {
    const parsed = asInput(input);
    const tenantId = toolTenantId();
    const hits = await toolTicketService().search(tenantId, parsed.query, {
      limit: parsed.limit ?? 20,
    });
    return toolResult({
      query: parsed.query,
      workspaceId: tenantId,
      principal: session?.id ?? null,
      count: hits.length,
      hits,
    });
  },
});
