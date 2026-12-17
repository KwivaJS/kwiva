import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { boot, login, teardown, type Booted } from "./harness";

describe("Panel back office", () => {
  let booted: Booted;
  let cookie: string;

  beforeAll(async () => {
    booted = await boot();
    await booted.seed();
    cookie = await login("owner@acme.test");
  });

  afterAll(async () => {
    await teardown(booted.app);
  });

  function routeIds(): string[] {
    return booted.app.manifest.flatMap((entry) =>
      entry.routeId === undefined ? [] : [entry.routeId]
    );
  }

  test("mounts the Panel RPC routes", () => {
    expect(routeIds()).toContain("panelOps");
    expect(routeIds()).toContain("panelHealth");
  });

  test("serves the operations dashboard for a member", async () => {
    const response = await booted.app.server.handle(
      new Request("http://localhost/panel", { headers: { cookie } })
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html.toLowerCase()).toContain("<!doctype html>");
    expect(html).toContain("Help Desk Operations");
  });

  test("serves the generated tickets resource page", async () => {
    const response = await booted.app.server.handle(
      new Request("http://localhost/panel/tickets", { headers: { cookie } })
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Tickets");
  });

  test("redirects anonymous visitors to the login gate", async () => {
    const response = await booted.app.server.handle(
      new Request("http://localhost/panel")
    );
    expect([302, 401]).toContain(response.status);
  });
});
