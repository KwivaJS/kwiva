import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { loadService } from "@kwivajs/core";
import {
  assertSentOn,
  fakeNotifications,
  notify,
  restoreNotifications,
} from "@kwivajs/notifications";

import { requireAppContext } from "#/app/context";
import { TicketAssignedNotification } from "#/app/notifications/ticket-assigned-notification";
import { Notification } from "#/app/models/notification";
import { TicketService } from "#/modules/desk/services/ticket-service";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import { User } from "#/modules/workspace/models/user";
import { boot, teardown, type Booted } from "./harness";

let booted: Booted;
let workspaceId: string;
let ownerId: string;
let agentId: string;

beforeAll(async () => {
  booted = await boot();
  await booted.seed();
  const workspace = await loadService(
    WorkspaceService,
    requireAppContext()
  ).bySlug("acme-support");
  if (workspace === null) throw new Error("seed did not create acme-support");
  workspaceId = workspace.id;
  const owner = await User.where("email", "owner@acme.test").first();
  const agent = await User.where("email", "agent@acme.test").first();
  if (owner === null || agent === null) throw new Error("seed users missing");
  ownerId = owner.id;
  agentId = agent.id;
});

afterAll(async () => {
  restoreNotifications();
  await teardown(booted.app);
});

describe("notifications", () => {
  test("assigning a ticket writes the database inbox row", async () => {
    const tickets = loadService(TicketService, requireAppContext());
    const created = await tickets.create({
      workspaceId,
      requesterId: ownerId,
      subject: "Notify the assignee",
      body: "please",
      priority: "normal",
    });
    await tickets.assign(workspaceId, created.id, agentId, ownerId);

    const rows = await Notification.where("user_id", agentId).get();
    const assigned = rows.map((row) => row as { type: string; payload?: unknown });
    const match = assigned.find((row) => row.type === "ticket.assigned");
    expect(match).toBeDefined();
    expect(JSON.stringify(match?.payload)).toContain(created.id);
  });

  test("one declaration selects mail and database channels", async () => {
    fakeNotifications();
    await notify(
      { id: agentId, email: "agent@acme.test" },
      TicketAssignedNotification,
      {
        ticketId: "t-1",
        workspaceId,
        subject: "Channels",
        assignedBy: ownerId,
      }
    );
    assertSentOn("mail");
    assertSentOn("database");
    restoreNotifications();
  });
});
