import { v } from "@kwiva/http";
import { defineMcpTool, type McpInput } from "@kwiva/mcp";

import { ticketServices } from "../../events/context";
import { toolResult, workspaceOf } from "./result";

type SearchInput = {
  query: string;
  workspaceId?: string;
  limit?: number;
};

function asInput(input: Record<string, unknown>): SearchInput {
  return {
    query: typeof input["query"] === "string" ? input["query"] : "",
    workspaceId:
      typeof input["workspaceId"] === "string"
        ? input["workspaceId"]
        : undefined,
    limit: typeof input["limit"] === "number" ? input["limit"] : undefined,
  };
}

// SearchTicketsTool — service-backed FTS for agents. The session supplies the
// workspace when the caller does not; the MCP envelope already re-checks the
// tenant scope and `tickets.read` ability around this handler.
export const SearchTicketsTool = defineMcpTool({
  name: "searchTicketsTool",
  description: "Search help-desk tickets by subject or body",
  ability: "tickets.read",
  input: v.object({
    query: v.pipe(v.string(), v.minLength(1)),
    workspaceId: v.optional(v.pipe(v.string(), v.minLength(1))),
    limit: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(100))),
  }) as unknown as McpInput,
  handler: async ({ input, session }) => {
    const parsed = asInput(input);
    const workspaceId = parsed.workspaceId ?? workspaceOf(session);
    const services = ticketServices();
    const hits =
      services === undefined || workspaceId === undefined
        ? []
        : await services.TicketService.search(workspaceId, parsed.query, {
            limit: parsed.limit ?? 20,
          });
    return toolResult({
      query: parsed.query,
      workspaceId: workspaceId ?? null,
      principal: session?.id ?? null,
      count: hits.length,
      hits,
    });
  },
});
