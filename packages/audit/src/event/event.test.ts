import { describe, expect, test } from "bun:test";

import {
  AUDIT_GENESIS,
  canonicalize,
  diffValues,
  hashEvent,
  hashableOf,
  redactValue,
  verifyAuditChain,
  type AuditEvent,
} from "./index";

async function makeEvent(
  overrides: Partial<AuditEvent> = {}
): Promise<AuditEvent> {
  const draft: AuditEvent = {
    id: "e1",
    actor: "u1",
    action: "Post.created",
    subject: { type: "Post", id: "p1" },
    changes: { title: { to: "Hello" } },
    at: new Date("2026-01-01T00:00:00.000Z"),
    prevHash: AUDIT_GENESIS,
    hash: "",
    ...overrides,
  };
  return { ...draft, hash: await hashEvent(hashableOf(draft)) };
}

describe("diffValues", () => {
  test("create records only the new side", () => {
    expect(diffValues(undefined, { title: "A", tags: [] })).toEqual({
      title: { to: "A" },
      tags: { to: [] },
    });
  });

  test("delete records only the old side", () => {
    expect(diffValues({ title: "A" }, undefined)).toEqual({
      title: { from: "A" },
    });
  });

  test("update records both sides and drops unchanged fields", () => {
    expect(
      diffValues(
        { title: "A", status: "open", tags: ["x"] },
        { title: "B", status: "open", tags: ["x"] }
      )
    ).toEqual({ title: { from: "A", to: "B" } });
  });

  test("nested objects and dates compare structurally", () => {
    const at = new Date("2026-01-01T00:00:00.000Z");
    expect(diffValues({ meta: { a: 1 }, at }, { meta: { a: 1 }, at })).toEqual(
      {}
    );
    expect(diffValues({ meta: { a: 1 } }, { meta: { a: 2 } })).toEqual({
      meta: { from: { a: 1 }, to: { a: 2 } },
    });
  });

  test("ignored fields never appear", () => {
    expect(
      diffValues(
        { title: "A", updatedAt: new Date(0) },
        { title: "A", updatedAt: new Date(1) },
        { ignore: ["updatedAt"] }
      )
    ).toEqual({});
  });
});

describe("redactValue", () => {
  test("matches key fragments case-insensitively and recurses", () => {
    const redacted = redactValue(
      {
        title: "ok",
        passwordHash: "hunter2",
        nested: { apiToken: "t", list: [{ secretKey: "s" }] },
      },
      ["password", "token", "secret"]
    );
    expect(redacted).toEqual({
      title: "ok",
      passwordHash: "[REDACTED]",
      nested: { apiToken: "[REDACTED]", list: [{ secretKey: "[REDACTED]" }] },
    });
  });

  test("scalars and dates pass through", () => {
    const at = new Date(0);
    expect(redactValue(at, ["date"])).toBe(at);
    expect(redactValue(7, ["x"])).toBe(7);
    expect(redactValue(null, ["x"])).toBeNull();
  });
});

describe("hash chain", () => {
  test("canonical JSON sorts keys and drops undefined", () => {
    expect(canonicalize({ b: 1, a: undefined, c: { z: 2, y: [3] } })).toBe(
      '{"b":1,"c":{"y":[3],"z":2}}'
    );
  });

  test("identical payloads hash identically", async () => {
    const one = await hashEvent({
      id: "e1",
      actor: "u1",
      action: "a",
      subjectType: "Post",
      at: new Date(0),
      prevHash: AUDIT_GENESIS,
    });
    const two = await hashEvent({
      prevHash: AUDIT_GENESIS,
      at: new Date(0),
      subjectType: "Post",
      action: "a",
      actor: "u1",
      id: "e1",
    });
    expect(one).toBe(two);
    expect(one).toMatch(/^[0-9a-f]{64}$/);
  });

  test("a linked chain verifies", async () => {
    const first = await makeEvent();
    const second = await makeEvent({
      id: "e2",
      prevHash: first.hash,
      at: new Date("2026-01-01T00:00:01.000Z"),
      action: "Post.updated",
    });
    expect(await verifyAuditChain([second, first])).toEqual({
      ok: true,
      checked: 2,
    });
  });

  test("tampered content fails on the recomputed hash", async () => {
    const first = await makeEvent();
    const second = await makeEvent({ id: "e2", prevHash: first.hash });
    const tampered = { ...second, action: "Post.deleted" };
    const result = await verifyAuditChain([first, tampered]);
    expect(result.ok).toBe(false);
    expect(result.brokenAt).toBe("e2");
    expect(result.reason).toBe("hash");
  });

  test("a removed middle event fails the prev-hash link", async () => {
    const first = await makeEvent();
    const second = await makeEvent({ id: "e2", prevHash: first.hash });
    const third = await makeEvent({ id: "e3", prevHash: second.hash });
    const result = await verifyAuditChain([first, third]);
    expect(result.ok).toBe(false);
    expect(result.brokenAt).toBe("e3");
    expect(result.reason).toBe("prev-hash");
  });

  test("an anchor verifies a pruned chain head", async () => {
    const kept = await makeEvent({ id: "e2", prevHash: "a".repeat(64) });
    expect((await verifyAuditChain([kept])).reason).toBe("prev-hash");
    expect(await verifyAuditChain([kept], { anchor: "a".repeat(64) })).toEqual({
      ok: true,
      checked: 1,
    });
  });
});
