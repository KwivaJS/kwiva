import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { defineModel } from "@kwivajs/data";
import {
  setupTestDb,
  teardownTestDb,
  truncateAll,
} from "@kwivajs/data/testing";

import { getAuditLog, initAudit, resetAudit } from "../runtime";
import { auditModel, createModelAuditStore } from "../store";

const Ticket = defineModel(
  (f) => ({
    tenantId: f.string().optional(),
    title: f.string(),
    status: f.string().default("open"),
    secret: f.string().optional(),
  }),
  { audited: true, timestamps: true }
);

const Plain = defineModel((f) => ({ title: f.string() }), {
  name: "audit_plain_notes",
  timestamps: true,
});

const AuditEvents = auditModel();

beforeAll(async () => {
  await setupTestDb([
    { name: "Ticket", model: Ticket },
    { name: "audit_plain_notes", model: Plain },
    { name: "audit_events", model: AuditEvents },
  ]);
});

beforeEach(async () => {
  await truncateAll();
  initAudit({
    store: createModelAuditStore(AuditEvents),
    config: { redactKeys: ["secret"], retentionDays: 30 },
  });
});

afterEach(() => resetAudit());

afterAll(teardownTestDb);

describe("model audit preset", () => {
  test("create/update/delete record diffs on the single audit table", async () => {
    const ticket = await Ticket.create({
      title: "Hello",
      tenantId: "t1",
      secret: "hunter2",
    } as never);
    await ticket.update({ status: "closed" } as never);
    await ticket.delete();

    const log = getAuditLog();
    expect(log).toBeDefined();
    const events = await log!.exportAll({ tenantId: "t1" });
    expect(events.map((event) => event.action).sort()).toEqual([
      "Ticket.created",
      "Ticket.deleted",
      "Ticket.updated",
    ]);

    const created = events.find((event) => event.action === "Ticket.created");
    expect(created?.subject.type).toBe("Ticket");
    expect(created?.subject.id).toBeDefined();
    expect(created?.changes).toMatchObject({
      title: { to: "Hello" },
      secret: "[REDACTED]",
    });

    const updated = events.find((event) => event.action === "Ticket.updated");
    expect(updated?.changes).toEqual({
      status: { from: "open", to: "closed" },
    });

    const deleted = events.find((event) => event.action === "Ticket.deleted");
    expect(deleted?.changes).toMatchObject({
      title: { from: "Hello" },
      status: { from: "closed" },
    });

    expect((await log!.verify({ tenantId: "t1" })).ok).toBe(true);
  });

  test("a model without `audited` records nothing", async () => {
    await Plain.create({ title: "quiet" } as never);
    expect((await getAuditLog()!.list()).length).toBe(0);
  });

  test("retention prunes the audit table through the model store", async () => {
    const log = getAuditLog()!;
    await log.record({
      action: "Old.event",
      subject: { type: "Ticket", id: "x" },
      tenantId: "t1",
      at: new Date("2020-01-01T00:00:00.000Z"),
    });
    await log.record({
      action: "New.event",
      subject: { type: "Ticket", id: "x" },
      tenantId: "t1",
    });
    const result = await log.prune();
    expect(result.removed).toBe(1);
    const left = await log.list({ tenantId: "t1" });
    expect(left.map((event) => event.action)).toEqual(["New.event"]);
  });
});
