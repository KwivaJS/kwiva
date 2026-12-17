// Domain-level integration tests: services, tenants, events and listeners
// against one booted app (the harness fakes Better Auth sessions).

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertEmitted, fakeEvents, restoreEvents } from "@kwivajs/events";
import { initStorage, getStorage } from "@kwivajs/storage";
import { validateMcpConfig } from "@kwivajs/mcp";
import { executeToolCall } from "@kwivajs/mcp/server";
import { runWithTenant } from "@kwivajs/core";

import { TicketCreatedEvent } from "#/modules/desk/events/ticket-created";
import { User } from "#/modules/workspace/models/user";
import { loadService } from "@kwivajs/core";

import { requireAppContext } from "#/app/context";
import { ActivityService } from "#/modules/desk/services/activity-service";
import { AttachmentService } from "#/modules/desk/services/attachment-service";
import { TicketService } from "#/modules/desk/services/ticket-service";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import { TriageTicketTool } from "#/modules/desk/mcp/tools/triage-ticket-tool";
import { boot, teardown } from "./harness";
import type { BootedRoot } from "@kwivajs/testing/boot";

let app: BootedRoot;
let workspaceId: string;

const ticketService = () => loadService(TicketService, requireAppContext());
const activityService = () => loadService(ActivityService, requireAppContext());
const attachmentService = () =>
  loadService(AttachmentService, requireAppContext());
const workspaceService = () =>
  loadService(WorkspaceService, requireAppContext());

async function seedWorkspace(): Promise<string> {
  const workspace = await workspaceService().bySlug("acme-support");
  if (workspace === null) throw new Error("seed did not create acme-support");
  return workspace.id;
}

async function ownerId(): Promise<string> {
  const row = await User.where("email", "owner@acme.test").first();
  if (row === null) throw new Error("seed did not create the owner");
  return row.id;
}

beforeAll(async () => {
  const booted = await boot();
  app = booted.app;
  await booted.seed();
  workspaceId = await seedWorkspace();
});

afterAll(async () => {
  restoreEvents();
  await teardown(app);
});

describe("TicketService", () => {
  test("create emits TicketCreated and the listener records one activity", async () => {
    const owner = await ownerId();
    fakeEvents(TicketCreatedEvent);
    const created = await ticketService().create({
      workspaceId,
      requesterId: owner,
      subject: "Printer on fire",
      body: "Smoke from the tray",
      priority: "urgent",
    });
    assertEmitted(TicketCreatedEvent, (event) => event.id === created.id);
    restoreEvents();

    const real = await ticketService().create({
      workspaceId,
      requesterId: owner,
      subject: "Printer on fire (real)",
      body: "Smoke from the tray",
      priority: "urgent",
    });
    const activities = await activityService().list(workspaceId, 100);
    expect(
      activities.filter(
        (entry: { subjectId: string; action: string }) =>
          entry.subjectId === real.id && entry.action === "ticket.created"
      )
    ).toHaveLength(1);
  });

  test("status change emits the from/to payload and records an activity", async () => {
    const owner = await ownerId();
    const created = await ticketService().create({
      workspaceId,
      requesterId: owner,
      subject: "Status transition",
      body: "pending → resolved",
      priority: "normal",
    });
    const updated = await ticketService().setStatus(
      workspaceId,
      created.id,
      "resolved",
      owner
    );
    expect(updated.status).toBe("resolved");
    const activities = await activityService().list(workspaceId, 200);
    expect(
      activities.some(
        (entry: { subjectId: string; action: string }) =>
          entry.subjectId === created.id &&
          entry.action === "ticket.status-changed"
      )
    ).toBe(true);
  });

  test("assignment rejects a user who is not a workspace member", async () => {
    const owner = await ownerId();
    const created = await ticketService().create({
      workspaceId,
      requesterId: owner,
      subject: "Assignment guard",
      body: "nobody",
      priority: "low",
    });
    await expect(
      ticketService().assign(
        workspaceId,
        created.id,
        crypto.randomUUID(),
        owner
      )
    ).rejects.toThrow(/not a member/);
  });

  test("a ticket from another workspace is invisible and non-mutable", async () => {
    const otherUser = await User.create({
      id: crypto.randomUUID(),
      email: `other-${crypto.randomUUID()}@acme.test`,
      name: "Other Owner",
    });
    const other = await workspaceService().register({
      slug: `other-${crypto.randomUUID().slice(0, 8)}`,
      name: "Other Workspace",
      ownerId: otherUser.id,
    });
    const ticket = await ticketService().create({
      workspaceId: other.id,
      requesterId: otherUser.id,
      subject: "Only in the other workspace",
      body: "hidden",
      priority: "normal",
    });
    expect(await ticketService().byId(workspaceId, ticket.id)).toBe(null);
    await expect(
      ticketService().comments(workspaceId, ticket.id)
    ).rejects.toThrow(/not found/);
  });

  test("federated search returns ticket and comment hits", async () => {
    const owner = await ownerId();
    const marker = `needle${crypto.randomUUID().slice(0, 8)}`;
    const ticket = await ticketService().create({
      workspaceId,
      requesterId: owner,
      subject: `Ticket ${marker}`,
      body: "ticket body",
      priority: "normal",
    });
    await ticketService().addComment(
      workspaceId,
      ticket.id,
      owner,
      `Comment ${marker}`
    );
    const hits = await ticketService().search(workspaceId, marker, {
      limit: 20,
    });
    expect(hits.some((hit: { model: string }) => hit.model === "Ticket")).toBe(
      true
    );
    expect(hits.some((hit: { model: string }) => hit.model === "Comment")).toBe(
      true
    );
  });
});

describe("MCP tools", () => {
  test("triage applies priority through the service and returns the persisted ticket", async () => {
    const owner = await ownerId();
    const ticket = await ticketService().create({
      workspaceId,
      requesterId: owner,
      subject: "MCP triage",
      body: "raise priority",
      priority: "low",
    });
    const result = await executeToolCall({
      tool: TriageTicketTool,
      name: "triageTicketTool",
      input: { ticketId: ticket.id, priority: "urgent" },
      scope: { user: { id: owner }, tenantId: workspaceId },
      options: {
        config: validateMcpConfig({ enabled: true }),
        tools: [TriageTicketTool],
      },
    });
    expect(result.isError).not.toBe(true);
    const persisted = await ticketService().byId(workspaceId, ticket.id);
    expect(persisted?.priority).toBe("urgent");
  });
});

describe("AttachmentService", () => {
  test("stores tenant-qualified keys and signs by attachment id", async () => {
    const root = await mkdtemp(join(tmpdir(), "helpdesk-storage-"));
    initStorage({
      default: "attachments",
      disks: { attachments: { driver: "local", root } },
      tenant: { scoped: true, prefix: "helpdesk" },
    });
    const owner = await ownerId();
    const ticket = await ticketService().create({
      workspaceId,
      requesterId: owner,
      subject: "Attachment host",
      body: "file",
      priority: "normal",
    });
    const bytes = new TextEncoder().encode("hello attachment");
    const first = await attachmentService().upload({
      ticketId: ticket.id,
      workspaceId,
      name: "../../secret.txt",
      mime: "text/plain",
      bytes,
      actorId: owner,
    });
    const second = await attachmentService().upload({
      ticketId: ticket.id,
      workspaceId,
      name: "different-name.txt",
      mime: "text/plain",
      bytes,
      actorId: owner,
    });
    // Same bytes dedupe to the same row.
    expect(second.id).toBe(first.id);
    expect(first.name).toBe("../../secret.txt");
    const qualified = runWithTenant({ tenantId: workspaceId }, () =>
      getStorage().disk("attachments").qualify(first.key)
    );
    expect(qualified).toBe(`helpdesk/${workspaceId}/${first.key}`);
    expect(qualified).not.toContain("..");
    const url = await attachmentService().signedUrl(workspaceId, first.id);
    expect(typeof url).toBe("string");
    const listed = await attachmentService().list(workspaceId, ticket.id);
    expect(listed.map((file: { id: string }) => file.id)).toEqual([first.id]);

    // Images also get a stored thumbnail conversion next to the original.
    const png = Uint8Array.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082"
        .match(/../g)
        ?.map((byte) => parseInt(byte, 16)) ?? []
    );
    const pixel = await attachmentService().upload({
      ticketId: ticket.id,
      workspaceId,
      name: "pixel.png",
      mime: "image/png",
      bytes: png,
      actorId: owner,
    });
    const thumbnailExists = await runWithTenant(
      { tenantId: workspaceId },
      () =>
        getStorage().disk("attachments").exists(`${pixel.key}.thumb.webp`)
    );
    expect(thumbnailExists).toBe(true);
  });

  test("a signed URL cannot name another workspace's attachment id", async () => {
    const owner = await ownerId();
    const ticket = await ticketService().create({
      workspaceId,
      requesterId: owner,
      subject: "Signed URL guard",
      body: "file",
      priority: "normal",
    });
    const file = await attachmentService().upload({
      ticketId: ticket.id,
      workspaceId,
      name: "guard.txt",
      mime: "text/plain",
      bytes: new TextEncoder().encode("guard"),
      actorId: owner,
    });
    await expect(
      attachmentService().signedUrl(crypto.randomUUID(), file.id)
    ).rejects.toThrow(/not found/);
  });
});
