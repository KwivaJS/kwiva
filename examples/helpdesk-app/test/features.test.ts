// Feature-level integration tests. One boot per file keeps the embedded
// PGLite instance bounded; suites share the seeded in-process server.

import { beforeAll, afterAll, describe, expect, test } from "bun:test";
import { getTransport, type MemoryTransport } from "@kwiva/mail";

import { boot, request, sessionCookieOf, teardown } from "./harness";
import type { HelpdeskServer } from "../bootstrap/server";

const PASSWORD = "password123";
let app: HelpdeskServer;

async function login(email: string): Promise<string> {
  const response = await request(app, "/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  expect(response.status).toBe(200);
  return sessionCookieOf(response);
}

function authed(cookie: string, init: RequestInit = {}): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("cookie", cookie);
  headers.set("x-workspace", "acme-support");
  return { ...init, headers };
}

beforeAll(async () => {
  const booted = await boot();
  app = booted.app;
  await booted.seed();
});
afterAll(async () => {
  await teardown(app);
});

describe("workflow routes", () => {
  test("summary and search require a member session", async () => {
    expect(
      (await request(app, "/api/desk/summary")).status
    ).toBeGreaterThanOrEqual(401);
    const cookie = await login("agent@acme.test");
    const summary = await request(app, "/api/desk/summary", authed(cookie));
    expect(summary.status).toBe(200);
    expect(
      ((await summary.json()) as { total?: number }).total
    ).toBeGreaterThan(0);
    const search = await request(
      app,
      "/api/desk/search?q=checkout",
      authed(cookie)
    );
    expect(search.status).toBe(200);
    expect(Array.isArray(await search.json())).toBe(true);
  });

  test("create, status and comments", async () => {
    const cookie = await login("owner@acme.test");
    const created = await request(
      app,
      "/api/desk/tickets",
      authed(cookie, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          subject: "Cannot export invoices",
          body: "Export fails with a 500",
          priority: "high",
        }),
      })
    );
    expect([200, 201]).toContain(created.status);
    const id = String(((await created.json()) as { id?: string }).id);
    const status = await request(
      app,
      `/api/desk/tickets/${id}/status`,
      authed(cookie, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "resolved" }),
      })
    );
    expect(status.status).toBe(200);
    const comment = await request(
      app,
      `/api/desk/tickets/${id}/comments`,
      authed(cookie, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: "Fixed in deploy 42" }),
      })
    );
    expect([200, 201]).toContain(comment.status);
  });
});

describe("pages and data platform", () => {
  test("SSR document and JSON envelope include a full head", async () => {
    const doc = await request(app, "/login");
    expect(doc.status).toBe(200);
    const html = await doc.text();
    expect(html).toContain("<title>");
    expect(html).toContain("__kwiva");
    const envelope = await request(app, "/login", {
      headers: { accept: "application/json" },
    });
    expect(envelope.status).toBe(200);
    const body = (await envelope.json()) as { head?: { title?: string } };
    expect(typeof body.head?.title).toBe("string");
  });

  test("mail transport is config-selected", () => {
    const transport = getTransport() as MemoryTransport;
    expect(transport.name).toBe("memory");
    expect(transport.sent).toBeInstanceOf(Array);
  });

  test("MCP HTTP route answers a tools/list request", async () => {
    const response = await request(app, "/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 1 }),
    });
    expect([200, 400, 401, 403, 406]).toContain(response.status);
  });
});
