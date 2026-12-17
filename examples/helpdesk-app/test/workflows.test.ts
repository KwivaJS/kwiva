// Durable workflow tests against an in-memory backend and the real app DB.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { loadService } from "@kwivajs/core";
import {
  sendWorkflowSignal,
  startWorker,
  tickWorkflows,
  withWorkflows,
} from "@kwivajs/workflows";

import { boot, teardown } from "./harness";
import type { BootedRoot } from "@kwivajs/testing/boot";
import { TicketService } from "#/modules/desk/services/ticket-service";
import { User } from "#/modules/workspace/models/user";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import { requireAppContext } from "#/app/context";
import {
  TicketEscalationWorkflow,
  ackSignal,
  escalationKey,
} from "#/modules/desk/workflows/ticket-escalation-workflow";

let app: BootedRoot;
let workspaceId: string;
let ownerId: string;

const ticketService = () => loadService(TicketService, requireAppContext());
const workspaceService = () =>
  loadService(WorkspaceService, requireAppContext());

beforeAll(async () => {
  const booted = await boot();
  app = booted.app;
  await booted.seed();
  const workspace = await workspaceService().bySlug("acme-support");
  if (workspace === null) throw new Error("missing seed workspace");
  workspaceId = workspace.id;
  const owner = await User.where("email", "owner@acme.test").first();
  if (owner === null) throw new Error("missing seed owner");
  ownerId = owner.id;
}, 30_000);

afterAll(async () => {
  await teardown(app);
});

async function createTicket(priority: "urgent" | "normal"): Promise<string> {
  const ticket = await ticketService().create({
    workspaceId,
    requesterId: ownerId,
    subject: `Escalation ${priority} ${crypto.randomUUID().slice(0, 8)}`,
    body: "workflow probe",
    priority,
  });
  return ticket.id;
}

describe("TicketEscalationWorkflow", () => {
  test("stable identity and idempotency key", () => {
    expect(TicketEscalationWorkflow.name).toBe("ticket-escalation");
    expect(TicketEscalationWorkflow.version).toBe("1");
    expect(escalationKey("t-1")).toBe("ticket-escalation:t-1");
    expect(ackSignal("t-1")).toBe("ticket.ack:t-1");
  });

  test("resolves when the ticket is closed after the SLA wait", async () => {
    const ticketId = await createTicket("urgent");
    await withWorkflows(
      [TicketEscalationWorkflow],
      async () => {
        const worker = await startWorker();
        const handle = await TicketEscalationWorkflow.start({
          workspaceId,
          ticketId,
          actorId: ownerId,
          slaMs: 0,
          ackTimeoutMs: 5_000,
        });
        await ticketService().setStatus(
          workspaceId,
          ticketId,
          "closed",
          ownerId
        );
        await tickWorkflows(worker, 8, 5);
        expect(await handle.result({ timeoutMs: 2_000 })).toBe("resolved");
        await worker.stop();
      },
      { autostart: false }
    );
  });

  test("escalates when nobody acknowledges", async () => {
    const ticketId = await createTicket("urgent");
    await withWorkflows(
      [TicketEscalationWorkflow],
      async () => {
        const worker = await startWorker();
        const handle = await TicketEscalationWorkflow.start({
          workspaceId,
          ticketId,
          actorId: ownerId,
          slaMs: 0,
          ackTimeoutMs: 0,
        });
        await tickWorkflows(worker, 12, 5);
        expect(await handle.result({ timeoutMs: 2_000 })).toBe("escalated");
        await worker.stop();
      },
      { autostart: false }
    );
  });

  test("acknowledgement stops escalation", async () => {
    const ticketId = await createTicket("urgent");
    await withWorkflows(
      [TicketEscalationWorkflow],
      async () => {
        const worker = await startWorker();
        const handle = await TicketEscalationWorkflow.start({
          workspaceId,
          ticketId,
          actorId: ownerId,
          slaMs: 0,
          ackTimeoutMs: 30_000,
        });
        await tickWorkflows(worker, 4, 5);
        await sendWorkflowSignal({
          signal: ackSignal(ticketId),
          data: { by: ownerId },
          idempotencyKey: `ticket.ack:${ticketId}:comment-1`,
        });
        await tickWorkflows(worker, 8, 5);
        expect(await handle.result({ timeoutMs: 2_000 })).toBe("acknowledged");
        await worker.stop();
      },
      { autostart: false }
    );
  });

  test("a missing ticket ends without side effects", async () => {
    const ticketId = crypto.randomUUID();
    await withWorkflows(
      [TicketEscalationWorkflow],
      async () => {
        const worker = await startWorker();
        const handle = await TicketEscalationWorkflow.start({
          workspaceId,
          ticketId,
          actorId: ownerId,
          slaMs: 0,
          ackTimeoutMs: 10,
        });
        await tickWorkflows(worker, 6, 5);
        expect(await handle.result({ timeoutMs: 2_000 })).toBe("missing");
        await worker.stop();
      },
      { autostart: false }
    );
  });
});
