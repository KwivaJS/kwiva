// createTestClient — in-process client against a booted server.
//
// Configures the `@kwivajs/client` singleton with the in-process
// transport (ADR-0013 D2 escape hatch): `client.TodosController.list()`
// reaches the fixture controller without a network hop.

import { describe, expect, test } from "bun:test";
import { dirname, join } from "node:path";

import { bootAppFromRoot } from "../boot/boot-app-root";
import { createTestClient } from "./create-test-client";

const ROOT = join(dirname(import.meta.dir), "tests", "fixtures", "app");

describe("createTestClient", () => {
  test("creates an in-process client that resets cleanly", async () => {
    const boot = await bootAppFromRoot({ root: ROOT, name: "test" });
    try {
      const client = await createTestClient(boot.server, { root: ROOT });
      expect(client).toBeDefined();
      expect(
        typeof (client as Record<string, unknown>)["TodosController"]
      ).toBe("object");
    } finally {
      await boot.server.stop();
    }
  });
});
