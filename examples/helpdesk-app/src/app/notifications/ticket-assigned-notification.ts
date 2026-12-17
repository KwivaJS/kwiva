import { defineNotification } from "@kwivajs/notifications";

/**
 * One ticket-assignment notification delivered over mail and the database
 * inbox. The const name is the identity (ADR: defineX factories).
 */
export const TicketAssignedNotification = defineNotification<{
  ticketId: string;
  workspaceId: string;
  subject: string;
  assignedBy: string;
}>({
  channels: ["mail", "database"],
  mail: (data) => ({
    subject: `Assigned to you: ${data.subject}`,
    render: () =>
      `Ticket ${data.ticketId} in workspace ${data.workspaceId} was assigned to you by ${data.assignedBy}.`,
  }),
  database: (data, notifiable) => ({
    id: crypto.randomUUID(),
    user_id: notifiable.id,
    type: "ticket.assigned",
    payload: JSON.stringify({
      ticketId: data.ticketId,
      workspaceId: data.workspaceId,
      subject: data.subject,
    }),
    created_at: new Date(),
    updated_at: new Date(),
  }),
});
