// Workflow client helpers for the desk module.
//
// Readiness comes from @kwivajs/workflows itself: whichever host initialized the
// runtime (the app bootstrap, `kwiva dev`, or tests) makes these helpers live.
// With no runtime they are safe no-ops.

import {
  hasWorkflowsRuntime,
  sendWorkflowSignal,
  type WorkflowHandle,
} from "@kwivajs/workflows";

import {
  TicketEscalationWorkflow,
  ackSignal,
  escalationKey,
  type TicketEscalationInput,
  type TicketEscalationOutcome,
} from "./ticket-escalation-workflow";

export function deskWorkflowsReady(): boolean {
  return hasWorkflowsRuntime();
}

/** Start (or reuse) the escalation run for one ticket. */
export function startTicketEscalation(
  input: TicketEscalationInput
): Promise<WorkflowHandle<TicketEscalationOutcome>> | undefined {
  if (!hasWorkflowsRuntime()) return undefined;
  return TicketEscalationWorkflow.start(input, {
    idempotencyKey: escalationKey(input.ticketId),
  });
}

/** Acknowledge an escalation when the assigned agent comments. */
export async function acknowledgeTicketEscalation(
  ticketId: string,
  commentId: string,
  userId: string
): Promise<void> {
  if (!hasWorkflowsRuntime()) return;
  await sendWorkflowSignal({
    signal: ackSignal(ticketId),
    data: { by: userId },
    idempotencyKey: `ticket.ack:${ticketId}:${commentId}`,
  });
}
