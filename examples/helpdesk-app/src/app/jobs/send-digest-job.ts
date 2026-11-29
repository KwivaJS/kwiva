import { getCache } from "@kwiva/core";
import { defineJob } from "@kwiva/jobs";
import { v } from "@kwiva/http";

import { ticketServices } from "../events/context";
import { TicketDigestMail } from "../mail/ticket-digest-mail";

export type SendDigestInput = {
  email: string;
  workspaceId: string;
  total: number;
  open: number;
  pending: number;
  resolved: number;
  closed: number;
};

// SendDigestJob — batches the summary counts into one digest mail. When the
// app context is bound it refreshes the authoritative summary first; the
// standalone mailable keeps the job useful in tests and CLI runs.
export const SendDigestJob = defineJob<SendDigestInput>({
  input: v.object({
    email: v.pipe(v.string(), v.email()),
    workspaceId: v.pipe(v.string(), v.minLength(1)),
    total: v.pipe(v.number(), v.minValue(0)),
    open: v.pipe(v.number(), v.minValue(0)),
    pending: v.pipe(v.number(), v.minValue(0)),
    resolved: v.pipe(v.number(), v.minValue(0)),
    closed: v.pipe(v.number(), v.minValue(0)),
  }),
  queue: "mail",
  tries: 3,
  backoff: "exponential",
  handler: async (input, ctx) => {
    const services = ticketServices();
    const summary =
      services === undefined
        ? undefined
        : await services.TicketService.summary(input.workspaceId);
    const counts = summary ?? {
      total: input.total,
      open: input.open,
      pending: input.pending,
      resolved: input.resolved,
      closed: input.closed,
    };
    await TicketDigestMail.send(input.email, {
      workspaceId: input.workspaceId,
      email: input.email,
      ...counts,
    });
    await getCache().set(`digest:${input.workspaceId}:${input.email}`, counts, {
      tags: [`tickets:${input.workspaceId}`],
    });
    ctx.logger.info("ticket digest sent", {
      workspaceId: input.workspaceId,
      total: counts.total,
    });
    return counts;
  },
});
