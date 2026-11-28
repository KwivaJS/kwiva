// bootAppFromRoot — shared boot seam (ADR-0024).
//
// Boots the fixture app root unlistened, with discovered controllers and
// pages mounted. The fixture has one controller (todos) and zero pages.

import { describe, expect, test } from "bun:test";
import { defineMiddleware } from "@kwiva/http";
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

  test("forwards OpenAPI and permission options to bootApp", async () => {
    const boot = await bootAppFromRoot({
      root: ROOT,
      name: "test",
      openAPI: { title: "Fixture API", version: "1.0.0" },
      enforceAutoRestPermissions: true,
    });
    try {
      const res = await boot.server.handle(
        new Request("http://localhost/openapi.json")
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { info?: { title?: string } };
      expect(body.info?.title).toBe("Fixture API");
    } finally {
      await boot.server.stop();
    }
  });

  test("accepts a page-middleware resolver without pages", async () => {
    const seen: string[] = [];
    const boot = await bootAppFromRoot({
      root: ROOT,
      name: "test",
      pageMiddleware: (pattern) => {
        seen.push(pattern);
        return pattern === "/todos"
          ? [defineMiddleware(async () => undefined)]
          : undefined;
      },
    });
    try {
      expect(boot.appUnits.pages).toBe(0);
      expect(seen).toEqual([]);
    } finally {
      await boot.server.stop();
    }
  });
});
