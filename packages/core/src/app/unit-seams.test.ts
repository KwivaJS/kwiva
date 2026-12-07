// Typed unit seams (ADR-0139 D3). The runtime assertions are trivial; the
// value of this file is the `@ts-expect-error` checks, which `tsc --noEmit`
// verifies: an empty interface used to accept primitives silently.

import { describe, expect, test } from "bun:test";

import { defineApp } from "./define-app";

describe("AppDefinition unit seams", () => {
  test("rejects primitive registrations", () => {
    // @ts-expect-error a controller must be a factory-produced object
    defineApp({ name: "bad", controllers: ["nope"] });
    // @ts-expect-error a service must be a factory-produced object
    defineApp({ name: "bad", services: [42] });
    expect(true).toBe(true);
  });

  test("accepts object registrations", () => {
    const app = defineApp({
      name: "ok",
      controllers: [{}],
      services: [{}],
    });
    expect(app.controllers).toHaveLength(1);
    expect(app.services).toHaveLength(1);
  });
});
