import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { boot, teardown, type Booted } from "./harness";

describe("i18n", () => {
  let booted: Booted;

  beforeAll(async () => {
    booted = await boot();
  });

  afterAll(async () => {
    await teardown(booted.app);
  });

  async function html(
    path: string,
    acceptLanguage?: string
  ): Promise<string> {
    const headers: Record<string, string> = {};
    if (acceptLanguage !== undefined) headers["accept-language"] = acceptLanguage;
    const response = await booted.app.server.handle(
      new Request(`http://localhost${path}`, { headers })
    );
    expect(response.status).toBe(200);
    return response.text();
  }

  test("English is the default catalog", async () => {
    expect(await html("/login")).toContain("Welcome back");
  });

  test("Accept-Language selects pt-BR", async () => {
    expect(await html("/login", "pt-BR,pt;q=0.9,en;q=0.8")).toContain(
      "Bem-vindo de volta"
    );
  });

  test("the locale query parameter resolves when no header is sent", async () => {
    expect(await html("/login?locale=pt-BR")).toContain("Bem-vindo de volta");
  });

  test("an unsupported locale falls back to English", async () => {
    expect(await html("/login", "de-DE")).toContain("Welcome back");
  });
});
