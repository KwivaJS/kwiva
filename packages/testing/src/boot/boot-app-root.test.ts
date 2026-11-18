// bootAppFromRoot — shared boot seam (ADR-0024).
//
// Boots the fixture app root unlistened, with discovered controllers and
// pages mounted. The fixture has one controller (todos) and zero pages.

import { describe, expect, test } from "bun:test";
import { dirname, join } from "node:path";

import { bootAppFromRoot } from "./boot-app-root";

const ROOT = join(dirname(import.meta.dir), "tests", "fixtures", "app");

describe("bootAppFromRoot", () => {
  test("boots unlistened with discovered controllers and a manifest", async () => {
    const boot = await bootAppFromRoot({ root: ROOT, name: "test" });
    try {
      expect(boot.appUnits.controllers).toBe(1);
      expect(boot.appUnits.pages).toBe(0);
      expect(boot.registry.controllers[0]?.name).toBe("TodosController");
      expect(boot.manifest.length).toBeGreaterThan(0);
      // The route is mounted; without a synced schema the data layer fails.
      const res = await boot.server.handle(
        new Request("http://localhost/todos")
      );
      expect(res.status).toBeGreaterThanOrEqual(400);
    } finally {
      await boot.server.stop();
    }
  });
});
