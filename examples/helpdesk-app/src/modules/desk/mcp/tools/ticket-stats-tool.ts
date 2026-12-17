import { v } from "@kwivajs/http";
import { defineMcpTool, type McpInput } from "@kwivajs/mcp";

import { toolResult, toolTenantId, toolTicketService } from "./result";

// TicketStatsTool — workspace summary for agents. Scoping is the MCP
// envelope's tenant; the tool never accepts a workspace id argument.
export const TicketStatsTool = defineMcpTool({
  name: "ticketStatsTool",
  description: "Count help-desk tickets by status and priority",
  ability: "tickets.read",
  input: v.object({}) as unknown as McpInput,
  handler: async ({ session }) => {
    const tenantId = toolTenantId();
    const summary = await toolTicketService().summary(tenantId);
    return toolResult({
      workspaceId: tenantId,
      principal: session?.id ?? null,
      summary,
    });
  },
});
