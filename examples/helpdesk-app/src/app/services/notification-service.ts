import { defineService, type AppContext } from "@kwiva/core";
import {
  getTransport,
  MemoryTransport,
  setTransport,
  type Transport,
} from "@kwiva/mail";

import type { TicketServiceApi, TicketView } from "../contracts";
import { inTenant } from "./scope";
import {
  DeskTicketAssignedMail,
  DeskTicketCreatedMail,
  DeskTicketDigestMail,
} from "./notification-mails";

let fallback: Transport | undefined;

/** Memory transport by default; a configured transport always wins. */
function mailer(): Transport {
  try {
    return getTransport();
  } catch {
    fallback ??= new MemoryTransport();
    setTransport(fallback);
    return fallback;
  }
}

function ticketsOf(context: AppContext): TicketServiceApi {
  return context.services["TicketService"] as unknown as TicketServiceApi;
}

/** Mail notifications for ticket creation, assignment and workspace digests. */
export const NotificationService = defineService<{
  ticketCreated(
    ticket: TicketView,
    recipients: readonly string[]
  ): Promise<void>;
  ticketAssigned(ticket: TicketView, assigneeEmail: string): Promise<void>;
  digest(workspaceId: string, recipients: readonly string[]): Promise<void>;
}>(({ context }) => ({
  async ticketCreated(ticket, recipients): Promise<void> {
    await Promise.all(
      recipients.map((email) =>
        DeskTicketCreatedMail.to(email).send({ ticket }, mailer())
      )
    );
  },

  async ticketAssigned(ticket, assigneeEmail): Promise<void> {
    await DeskTicketAssignedMail.to(assigneeEmail).send({ ticket }, mailer());
  },

  async digest(workspaceId, recipients): Promise<void> {
    const tickets = await inTenant(workspaceId, () =>
      ticketsOf(context).list(workspaceId, { status: "open", limit: 20 })
    );
    await Promise.all(
      recipients.map((email) =>
        DeskTicketDigestMail.to(email).send({ workspaceId, tickets }, mailer())
      )
    );
  },
}));
