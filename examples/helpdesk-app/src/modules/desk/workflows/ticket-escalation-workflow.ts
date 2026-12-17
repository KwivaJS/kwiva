import { runWithTenant } from "@kwivajs/core";
import { getDb } from "@kwivajs/data";
import { defineWorkflow } from "@kwivajs/workflows";

export interface TicketEscalationInput {
  readonly workspaceId: string;
  readonly ticketId: string;
  readonly actorId: string;
  /** Shortened in tests; production uses four hours. */
  readonly slaMs?: number;
  /** Shortened in tests; production uses one day. */
  readonly ackTimeoutMs?: number;
}

export type TicketEscalationOutcome =
  "resolved" | "acknowledged" | "escalated" | "missing";

/** Signal name for a ticket acknowledgement. */
export function ackSignal(ticketId: string): string {
  return `ticket.ack:${ticketId}`;
}

/** Stable idempotency key so duplicate ticket events start one run. */
export function escalationKey(ticketId: string): string {
  return `ticket-escalation:${ticketId}`;
}

interface TicketSnapshot {
  status: string;
  assigneeId: string | null;
}

async function readTicket(
  workspaceId: string,
  ticketId: string
): Promise<TicketSnapshot | null> {
  return runWithTenant({ tenantId: workspaceId }, async () => {
    const row = await getDb()
      .selectFrom("tickets")
      .select(["status", "assignee_id"])
      .where("workspace_id", "=", workspaceId)
      .where("id", "=", ticketId)
      .where("deleted_at", "is", null)
      .executeTakeFirst();
    if (row === undefined) return null;
    return {
      status: String(row["status"]),
      assigneeId:
        typeof row["assignee_id"] === "string" ? row["assignee_id"] : null,
    };
  });
}

/**
 * TicketEscalationWorkflow — waits for an SLA window, rechecks the ticket,
 * asks the assigned agent for an acknowledgement, and escalates to the owner
 * when nobody responds. Side effects always happen inside `step.run`.
 */
export const TicketEscalationWorkflow = defineWorkflow<
  TicketEscalationInput,
  TicketEscalationOutcome
>(
  {
    name: "ticket-escalation",
    version: "1",
  },
  async ({ input, step }) => {
    const ticket = await step.run({ name: "load-ticket" }, () =>
      readTicket(input.workspaceId, input.ticketId)
    );
    if (ticket === null) return "missing";

    await step.sleep("sla-wait", `${input.slaMs ?? 14_400_000}ms`);

    const current = await step.run({ name: "recheck-ticket" }, () =>
      readTicket(input.workspaceId, input.ticketId)
    );
    if (
      current === null ||
      current.status === "resolved" ||
      current.status === "closed"
    ) {
      return "resolved";
    }

    // The notification listener owns ticket mail; this step records the
    // intent (and keeps a stable replayable marker) without sending bytes.
    await step.run({ name: "notify-agent" }, () => ({
      ticketId: input.ticketId,
      assigneeId: current.assigneeId,
    }));

    const ack = await step.waitForSignal<{ by: string }>({
      name: "agent-ack",
      signal: ackSignal(input.ticketId),
      timeout: input.ackTimeoutMs ?? 86_400_000,
    });
    if (ack !== null) return "acknowledged";

    await step.run({ name: "escalate-owner" }, () => ({
      ticketId: input.ticketId,
      workspaceId: input.workspaceId,
      escalatedBy: input.actorId,
    }));
    return "escalated";
  }
);
