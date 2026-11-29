import { getDb } from "@kwiva/data";
import { v } from "@kwiva/http";
import { defineMcpTool, type McpInput } from "@kwiva/mcp";

import type {
  DeskSummary,
  TicketPriority,
  TicketStatus,
} from "../../contracts";
import { ticketServices } from "../../events/context";
import { toolResult, workspaceOf } from "./result";

const STATUSES: readonly TicketStatus[] = [
  "open",
  "pending",
  "resolved",
  "closed",
];
const PRIORITIES: readonly TicketPriority[] = [
  "low",
  "normal",
  "high",
  "urgent",
];

type MutableSummary = { -readonly [K in keyof DeskSummary]: DeskSummary[K] };

function emptySummary(): MutableSummary {
  return {
    total: 0,
    open: 0,
    pending: 0,
    resolved: 0,
    closed: 0,
    byPriority: { low: 0, normal: 0, high: 0, urgent: 0 },
  };
}

async function countRows(): Promise<DeskSummary> {
  const rows = await getDb()
    .selectFrom("tickets")
    .select(["status", "priority"])
    .where("deleted_at", "is", null)
    .execute();
  const summary = emptySummary();
  for (const row of rows) {
    const status = String(row["status"]);
    const priority = String(row["priority"]);
    summary.total += 1;
    if (STATUSES.some((entry) => entry === status)) {
      summary[status as TicketStatus] += 1;
    }
    if (PRIORITIES.some((entry) => entry === priority)) {
      summary.byPriority[priority as TicketPriority] += 1;
    }
  }
  return summary;
}

// TicketStatsTool — workspace summary for agents; falls back to a direct
// aggregate when no service container was bound at boot.
export const TicketStatsTool = defineMcpTool({
  name: "ticketStatsTool",
  description: "Count help-desk tickets by status and priority",
  ability: "tickets.read",
  input: v.object({
    workspaceId: v.optional(v.pipe(v.string(), v.minLength(1))),
  }) as unknown as McpInput,
  handler: async ({ input, session }) => {
    const provided =
      typeof input["workspaceId"] === "string"
        ? input["workspaceId"]
        : undefined;
    const workspaceId = provided ?? workspaceOf(session);
    const services = ticketServices();
    const summary =
      services !== undefined && workspaceId !== undefined
        ? await services.TicketService.summary(workspaceId)
        : await countRows();
    return toolResult({
      workspaceId: workspaceId ?? null,
      principal: session?.id ?? null,
      summary,
    });
  },
});
