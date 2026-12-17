// Mail consolidation — the Desk* adapters must escape user text through the
// shared Ticket*Mail templates and render every digest row.

import { afterEach, describe, expect, test } from "bun:test";
import { MemoryTransport, resetTransport, setTransport } from "@kwivajs/mail";

import {
  DeskTicketCreatedMail,
  DeskTicketDigestMail,
} from "#/modules/desk/mail";
import type { TicketView } from "#/app/contracts";

let transport: MemoryTransport;

function ticket(
  subject: string,
  status: TicketView["status"] = "open"
): TicketView {
  return {
    id: "t-1",
    workspaceId: "w-1",
    subject,
    body: "body text",
    status,
    priority: "normal",
    requesterId: "user-1",
    assigneeId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function useMail(): MemoryTransport {
  transport = new MemoryTransport();
  setTransport(transport);
  return transport;
}

afterEach(() => {
  resetTransport();
});

describe("DeskTicket mail adapters", () => {
  test("escapes a <script> payload in a ticket subject", async () => {
    const sent = useMail();
    const payload = "<script>alert(1)</script>";
    await DeskTicketCreatedMail.to("agent@helpdesk.local").send({
      ticket: ticket(payload),
    });

    expect(sent.sent).toHaveLength(1);
    const message = sent.sent[0];
    expect(message).toBeDefined();
    const html = message?.html ?? "";
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
  });

  test("digest renders all ticket rows", async () => {
    const sent = useMail();
    const tickets = [
      ticket("Checkout is broken", "open"),
      ticket("Export fails", "pending"),
      ticket("Login loop", "resolved"),
    ];
    await DeskTicketDigestMail.to("agent@helpdesk.local").send({
      workspaceId: "w-1",
      tickets,
    });

    const message = sent.sent[0];
    expect(message).toBeDefined();
    const html = message?.html ?? "";
    expect(html).toContain("Checkout is broken");
    expect(html).toContain("Export fails");
    expect(html).toContain("Login loop");
    expect(html.match(/<li>/g) ?? []).toHaveLength(3);
    expect(message?.subject).toContain("1 open");
  });
});
