import { loadService } from "@kwivajs/core";
import { defineJob } from "@kwivajs/jobs";
import { v } from "@kwivajs/http";

import { requireAppContext } from "#/app/context";
import { TicketService } from "#/modules/desk/services/ticket-service";
import { TicketDigestMail } from "#/modules/desk/mail/ticket-digest-mail";

export type SendDigestInput = {
  email: string;
  workspaceId: string;
};

// SendDigestJob — renders one digest mail from the authoritative summary.
// The workspace is part of the job input so the payload is self-describing.
export const SendDigestJob = defineJob<SendDigestInput>({
  input: v.object({
    email: v.pipe(v.string(), v.email()),
    workspaceId: v.pipe(v.string(), v.minLength(1)),
  }),
  queue: "mail",
  tries: 3,
  backoff: "exponential",
  handler: async (input, ctx) => {
    const summary = await loadService(
      TicketService,
      requireAppContext()
    ).summary(input.workspaceId);
    await TicketDigestMail.send(input.email, {
      workspaceId: input.workspaceId,
      email: input.email,
      total: summary.total,
      open: summary.open,
      pending: summary.pending,
      resolved: summary.resolved,
      closed: summary.closed,
    });
    ctx.logger.info("ticket digest sent", {
      workspaceId: input.workspaceId,
      total: summary.total,
    });
    return summary;
  },
});
