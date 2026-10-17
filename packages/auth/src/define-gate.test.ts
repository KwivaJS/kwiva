// defineGate — one-off composable ability checks.

import { describe, expect, test } from "bun:test";

import type { User } from "@kwiva/core";

import { checkGate, defineGate } from "./define-gate";

const ADA: User = { id: "ada", role: "editor" };
const GRACE: User = { id: "grace", role: "reader" };

const onlyEditors = defineGate((user) => (user as User)?.role === "editor");
const tenantOwner = defineGate(
  (user, tenant?: { ownerId: string }) => (user as User)?.id === tenant?.ownerId
);

describe("defineGate", () => {
  test("checkGate runs the check", () => {
    expect(checkGate(onlyEditors, ADA)).toBe(true);
    expect(checkGate(onlyEditors, GRACE)).toBe(false);
  });

  test("gates take an optional resource", () => {
    expect(checkGate(tenantOwner, ADA, { ownerId: "ada" })).toBe(true);
    expect(checkGate(tenantOwner, GRACE, { ownerId: "ada" })).toBe(false);
  });

  test("guest-aware gates receive absent users", () => {
    const guestsOk = defineGate((user) => user === null || user === undefined);
    expect(checkGate(guestsOk, null)).toBe(true);
    expect(checkGate(guestsOk, undefined)).toBe(true);
    expect(checkGate(guestsOk, ADA)).toBe(false);
  });

  test("null-dereferencing gates fail closed", () => {
    // `(user).role` on null throws → false.
    const strict = defineGate((user) => (user as User).role === "editor");
    expect(checkGate(strict, null)).toBe(false);
    expect(checkGate(strict, undefined)).toBe(false);
  });

  test("non-boolean results deny", () => {
    const sloppy = defineGate(() => "yes" as unknown as boolean);
    expect(checkGate(sloppy, ADA)).toBe(false);
  });

  test("throwing checks deny", () => {
    const broken = defineGate(() => {
      throw new Error("boom");
    });
    expect(checkGate(broken, ADA)).toBe(false);
  });

  test("gates are frozen and branded", () => {
    expect(Object.isFrozen(onlyEditors)).toBe(true);
    expect(onlyEditors.kind).toBe("gate");
  });

  test("defineGate requires a function", () => {
    expect(() => defineGate("nope" as never)).toThrow(TypeError);
  });
});
