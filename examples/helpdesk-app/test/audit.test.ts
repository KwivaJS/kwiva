import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { audit, getAuditLog, REDACTED } from "@kwivajs/audit";
import { loadService } from "@kwivajs/core";

import { requireAppContext } from "#/app/context";
import { TicketService } from "#/modules/desk/services/ticket-service";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import { User } from "#/modules/workspace/models/user";
import { boot, teardown, type Booted } from "./harness";

let booted: Booted;
let workspaceId: string;
let ownerId: string;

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
  if (owner === null) throw new Error("seed did not create the owner");
  ownerId = owner.id;
});

afterAll(async () => {
  await teardown(booted.app);
});

describe("audit trail", () => {
  test("ticket mutations append chained audit events", async () => {
    const tickets = loadService(TicketService, requireAppContext());
    const created = await tickets.create({
      workspaceId,
      requesterId: ownerId,
      subject: "Audit trail",
      body: "every mutation leaves a hash-chained event",
      priority: "normal",
    });
    await tickets.setStatus(workspaceId, created.id, "resolved", ownerId);

    const log = getAuditLog();
    expect(log).toBeDefined();
    const events = await log?.list({
      tenantId: workspaceId,
      subjectId: created.id,
    });
    expect(events?.map((event) => event.action).sort()).toEqual([
      "ticket.created",
      "ticket.status-changed",
    ]);
    const verification = await log?.verify({ tenantId: workspaceId });
    expect(verification?.ok).toBe(true);
  });

  test("configured keys are redacted before storage", async () => {
    await audit({
      action: "probe.redaction",
      subject: { type: "Probe", id: "p-1" },
      changes: { password: "hunter2", token: "abc", note: "kept" },
      tenantId: workspaceId,
    });
    const events = await getAuditLog()?.list({
      tenantId: workspaceId,
      action: "probe.redaction",
    });
    const changes = events?.[0]?.changes as Record<string, unknown>;
    expect(changes["password"]).toBe(REDACTED);
    expect(changes["token"]).toBe(REDACTED);
    expect(changes["note"]).toBe("kept");
  });
});
