import { describe, expect, test } from "bun:test";

import { boot, login, request, teardown } from "./harness";

describe("helpdesk-app smoke", () => {
  test("serves an unauthenticated health endpoint", async () => {
    const { app } = await boot();
    try {
      const response = await request(app, "/health");
      expect(response.status).toBe(200);
      const body = (await response.json()) as { status: string };
      expect(body.status).toBe("ok");
    } finally {
      await teardown(app);
    }
  });

  test("boots with auto REST, OpenAPI and custom desk routes", async () => {
    const { app } = await boot();
    try {
      const openapi = await request(app, "/openapi.json");
      expect(openapi.status).toBe(200);
      const doc = (await openapi.json()) as {
        paths?: Record<string, unknown>;
      };
      expect(
        Object.keys(doc.paths ?? {}).some((p) => p.startsWith("/api/"))
      ).toBe(true);

      const unauthorized = await request(app, "/api/desk/summary");
      expect(unauthorized.status).toBeGreaterThanOrEqual(400);

      const docs = await request(app, "/api/desk/search", {
        headers: { accept: "application/json" },
      });
      expect(docs.status).toBeGreaterThanOrEqual(400);
    } finally {
      await teardown(app);
    }
  });

  test("seeded demo users resolve a member session", async () => {
    const { app: booted, seed } = await boot();
    try {
      await seed();
      const agent = await login("agent@acme.test");
      expect(agent).toContain("kwiva_session=");

      const owner = await login("owner@acme.test");
      expect(owner).toContain("kwiva_session=");
    } finally {
      await teardown(booted);
    }
  });
});
