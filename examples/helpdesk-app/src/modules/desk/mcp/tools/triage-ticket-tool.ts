import { KwivaError } from "@kwivajs/core";
import { v } from "@kwivajs/http";
import { defineMcpTool, type McpInput } from "@kwivajs/mcp";

import type { TicketPriority, TicketStatus } from "#/app/contracts";
import { toolResult, toolTenantId, toolTicketService } from "./result";

type TriageInput = {
  ticketId: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  assigneeId?: string;
};

function asInput(input: Record<string, unknown>): TriageInput {
  const status = input["status"];
  const priority = input["priority"];
  return {
    ticketId: typeof input["ticketId"] === "string" ? input["ticketId"] : "",
    status: typeof status === "string" ? (status as TicketStatus) : undefined,
    priority:
      typeof priority === "string" ? (priority as TicketPriority) : undefined,
    assigneeId:
      typeof input["assigneeId"] === "string" ? input["assigneeId"] : undefined,
  };
}

// TriageTicketTool — applies status/priority/assignment through the service
// (which emits the domain events) and returns the persisted ticket.
export const TriageTicketTool = defineMcpTool({
  name: "triageTicketTool",
  description: "Assign, reprioritise or move a ticket to another status",
  ability: "tickets.assign",
  input: v.object({
    ticketId: v.pipe(v.string(), v.minLength(1)),
    status: v.optional(v.picklist(["open", "pending", "resolved", "closed"])),
    priority: v.optional(v.picklist(["low", "normal", "high", "urgent"])),
    assigneeId: v.optional(v.pipe(v.string(), v.minLength(1))),
  }) as unknown as McpInput,
  handler: async ({ input, session }) => {
    const actorId = session?.id;
    if (actorId === undefined || actorId === "") {
      throw new KwivaError("UNAUTHORIZED", "Authentication required");
    }
    const parsed = asInput(input);
    const tenantId = toolTenantId();
    const tickets = toolTicketService();
    if (parsed.status !== undefined) {
      await tickets.setStatus(
        tenantId,
        parsed.ticketId,
        parsed.status,
        actorId
      );
    }
    if (parsed.priority !== undefined) {
      await tickets.setPriority(
        tenantId,
        parsed.ticketId,
        parsed.priority,
        actorId
      );
    }
    if (parsed.assigneeId !== undefined) {
      await tickets.assign(
        tenantId,
        parsed.ticketId,
        parsed.assigneeId,
        actorId
      );
    }
    const ticket = await tickets.byId(tenantId, parsed.ticketId);
    return toolResult({
      ticketId: parsed.ticketId,
      principal: actorId,
      ticket,
    });
  },
});
