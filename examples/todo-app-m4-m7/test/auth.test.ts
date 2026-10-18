// M5 auth regressions: registration, credential checks, rate limiting,
// tamper-evident cookies, and cross-user store isolation.

import { afterEach, describe, expect, test } from "bun:test";

import {
  authed,
  boot,
  bootWithUser,
  sessionCookieOf,
  teardown,
} from "./harness";

const postJson = (
  path: string,
  body: unknown,
  init: RequestInit = {}
): Request =>
  new Request(`http://localhost${path}`, {
    ...init,
    method: "POST",
    headers: { "content-type": "application/json", ...init.headers },
    body: JSON.stringify(body),
  });

afterEach(async () => {
  await teardown();
});

describe("auth", () => {
  test("register issues a session; duplicates conflict", async () => {
    const { server } = await boot();

    const first = await server.handle(
      postJson("/auth/register", {
        email: "new@example.com",
        password: "long-enough-password",
      })
    );
    expect(first.status).toBe(201);
    const body = (await first.json()) as {
      user: { id: string; email: string };
    };
    expect(body.user.email).toBe("new@example.com");
    const cookie = sessionCookieOf(first);
    expect(cookie).not.toBe("");

    const sessionRes = await server.handle(
      new Request("http://localhost/session", authed({}, { cookie }))
    );
    expect(sessionRes.status).toBe(200);
    const session = (await sessionRes.json()) as { user: { id: string } };
    expect(session.user.id).toBe(body.user.id);

    const duplicate = await server.handle(
      postJson("/auth/register", {
        email: "new@example.com",
        password: "long-enough-password",
      })
    );
    expect(duplicate.status).toBe(409);
    await duplicate.arrayBuffer().catch(() => undefined);
  });

  test("registration validates email and password length", async () => {
    const { server } = await boot();

    const badEmail = await server.handle(
      postJson("/auth/register", { email: "nope", password: "long-enough" })
    );
    expect(badEmail.status).toBe(422);
    await badEmail.arrayBuffer().catch(() => undefined);

    const short = await server.handle(
      postJson("/auth/register", { email: "a@b.co", password: "short" })
    );
    expect(short.status).toBe(422);
    // Field errors ride the standard error envelope (`error.fields`), the same
    // shape `ctx.input` validation produces.
    const shortBody = (await short.json()) as {
      error?: { code?: string; fields?: Record<string, unknown> };
    };
    expect(shortBody.error?.code).toBe("VALIDATION");
    expect(shortBody.error?.fields).toHaveProperty("password");
  });

  test("login rejects bad credentials and missing fields", async () => {
    const { server } = await boot();
    await server
      .handle(
        postJson("/auth/register", {
          email: "user@example.com",
          password: "long-enough",
        })
      )
      .then((res) => res.arrayBuffer());

    const wrong = await server.handle(
      postJson("/auth/login", {
        email: "user@example.com",
        password: "nope-nope",
      })
    );
    expect(wrong.status).toBe(401);
    await wrong.arrayBuffer().catch(() => undefined);

    const missing = await server.handle(postJson("/auth/login", { email: "" }));
    expect(missing.status).toBe(422);
    await missing.arrayBuffer().catch(() => undefined);

    const ok = await server.handle(
      postJson("/auth/login", {
        email: "user@example.com",
        password: "long-enough",
      })
    );
    expect(ok.status).toBe(200);
    await ok.arrayBuffer().catch(() => undefined);
  });

  test("tampered session cookies are rejected", async () => {
    const { booted, session } = await bootWithUser("tampered@example.com");

    const parts = session.cookie.split("=");
    const value = parts[1] ?? "";
    const flipped = value.endsWith("0")
      ? `${value.slice(0, -1)}1`
      : `${value.slice(0, -1)}0`;

    const res = await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed({}, { cookie: `kwiva_session=${flipped}` })
      )
    );
    expect(res.status).toBe(401);
    await res.arrayBuffer().catch(() => undefined);
  });

  test("login attempts are rate limited", async () => {
    const { server } = await boot();
    await server
      .handle(
        postJson("/auth/register", {
          email: "limit@example.com",
          password: "long-enough",
        })
      )
      .then((res) => res.arrayBuffer());

    const statuses: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      const res = await server.handle(
        postJson("/auth/login", {
          email: "limit@example.com",
          password: "wrong-password",
        })
      );
      statuses.push(res.status);
      await res.arrayBuffer().catch(() => undefined);
    }
    expect(statuses).toContain(429);
  });
});
