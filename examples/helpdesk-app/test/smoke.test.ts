import { describe, expect, test } from "bun:test";

import { boot, request, sessionCookieOf, teardown } from "./harness";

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

  test("registers and logs in a user", async () => {
    const { app } = await boot();
    try {
      const email = "owner@example.com";
      const registered = await request(app, "/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          password: "secret-password",
          name: "Owner",
        }),
      });
      expect([200, 201, 409]).toContain(registered.status);
      await registered.arrayBuffer().catch(() => undefined);

      const login = await request(app, "/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password: "secret-password" }),
      });
      expect(login.status).toBe(200);
      expect(sessionCookieOf(login)).not.toBe("");
    } finally {
      await teardown(app);
    }
  });
});
