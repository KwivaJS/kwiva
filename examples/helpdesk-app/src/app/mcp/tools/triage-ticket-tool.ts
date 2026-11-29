import { getDb } from "@kwiva/data";
import { v } from "@kwiva/http";
import { defineMcpTool, type McpInput } from "@kwiva/mcp";

import type { TicketPriority, TicketStatus } from "../../contracts";
import { ticketServices } from "../../events/context";
import { toolResult, workspaceOf } from "./result";

type TriageInput = {
  ticketId: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  assigneeId?: string;
  workspaceId?: string;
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
    workspaceId:
      typeof input["workspaceId"] === "string"
        ? input["workspaceId"]
        : undefined,
  };
}

async function applyPatch(
  input: TriageInput,
  workspaceId: string | undefined
): Promise<void> {
  const services = ticketServices();
  if (services !== undefined) {
    if (input.status !== undefined) {
      await services.TicketService.setStatus(input.ticketId, input.status);
    }
    if (input.assigneeId !== undefined) {
      await services.TicketService.assign(input.ticketId, input.assigneeId);
    }
    return;
  }
  const patch: Record<string, unknown> = {};
  if (input.status !== undefined) patch["status"] = input.status;
  if (input.priority !== undefined) patch["priority"] = input.priority;
  if (input.assigneeId !== undefined) patch["assignee_id"] = input.assigneeId;
  if (Object.keys(patch).length === 0) return;
  const query = getDb()
    .updateTable("tickets")
    .set(patch)
    .where("id", "=", input.ticketId);
  await (
    workspaceId === undefined
      ? query
      : query.where("workspace_id", "=", workspaceId)
  ).execute();
}

// TriageTicketTool — validates status/priority enums with `v`, scopes writes
// to the session workspace, and delegates to TicketService when available.
export const TriageTicketTool = defineMcpTool({
  name: "triageTicketTool",
  description: "Assign, reprioritise or move a ticket to another status",
  ability: "tickets.assign",
  input: v.object({
    ticketId: v.pipe(v.string(), v.minLength(1)),
    status: v.optional(v.picklist(["open", "pending", "resolved", "closed"])),
    priority: v.optional(v.picklist(["low", "normal", "high", "urgent"])),
    assigneeId: v.optional(v.pipe(v.string(), v.minLength(1))),
    workspaceId: v.optional(v.pipe(v.string(), v.minLength(1))),
  }) as unknown as McpInput,
  handler: async ({ input, session }) => {
    const parsed = asInput(input);
    const workspaceId = parsed.workspaceId ?? workspaceOf(session);
    await applyPatch(parsed, workspaceId);
    return toolResult({
      ticketId: parsed.ticketId,
      workspaceId: workspaceId ?? null,
      status: parsed.status ?? null,
      priority: parsed.priority ?? null,
      assigneeId: parsed.assigneeId ?? null,
      principal: session?.id ?? null,
    });
  },
});
