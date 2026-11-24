// Identity flows — attempt / login / logout.

import { describe, expect, test } from "bun:test";

import type { User } from "@kwiva/core";

import {
  attempt,
  clientIp,
  login,
  logout,
  type IdentityOptions,
} from "./login";
import {
  createMemorySessionStore,
  createMemoryUserStore,
  hashPassword,
  type SessionOptions,
} from "./session";

const SECRET = "test-secret-32-chars-minimum-here!";

async function userStore(): Promise<ReturnType<typeof createMemoryUserStore>> {
  const hash = await hashPassword("correct-horse");
  const user: User = {
    id: "u1",
    email: "ada@example.com",
    password: hash,
  };
  return createMemoryUserStore([user]);
}

function options(
  store: ReturnType<typeof createMemorySessionStore>,
  users: ReturnType<typeof createMemoryUserStore>,
  extra: Partial<IdentityOptions> = {}
): IdentityOptions {
  return { secret: SECRET, store, users, ...extra };
}

describe("attempt", () => {
  test("valid credentials create a session + cookie", async () => {
    const store = createMemorySessionStore();
    const result = await attempt(
      { email: "ada@example.com", password: "correct-horse" },
      options(store, await userStore())
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.user.id).toBe("u1");
    expect(result.session.userId).toBe("u1");
    expect(result.setCookie).toContain("kwiva_session=");
    expect(result.rememberCookie).toBeUndefined();
    expect(await store.get(result.session.id)).not.toBeNull();
  });

  test("wrong password and unknown email both read as invalid", async () => {
    const store = createMemorySessionStore();
    const users = await userStore();
    const wrong = await attempt(
      { email: "ada@example.com", password: "nope" },
      options(store, users)
    );
    expect(wrong).toEqual({ ok: false, reason: "invalid" });
    const unknown = await attempt(
      { email: "nobody@example.com", password: "correct-horse" },
      options(store, users)
    );
    expect(unknown).toEqual({ ok: false, reason: "invalid" });
  });

  test("remember-me creates a long-lived session + remember cookie", async () => {
    const store = createMemorySessionStore();
    const result = await attempt(
      { email: "ada@example.com", password: "correct-horse", remember: true },
      options(store, await userStore(), { rememberMaxAge: 999 })
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session.remember).toBe(true);
    expect(result.rememberCookie).toContain("kwiva_remember=");
    expect(result.rememberCookie).toContain("Max-Age=999");
  });

  test("rate limiting locks out after the window fills", async () => {
    const store = createMemorySessionStore();
    const users = await userStore();
    const base = options(store, users, {
      ip: "1.2.3.4",
      loginRateLimit: { max: 2, windowMs: 60_000 },
    });
    // Two invalid attempts consume the window…
    expect(
      await attempt({ email: "ada@example.com", password: "no" }, base)
    ).toEqual({ ok: false, reason: "invalid" });
    expect(
      await attempt({ email: "ada@example.com", password: "no" }, base)
    ).toEqual({ ok: false, reason: "invalid" });
    // …the third is locked out even with correct credentials.
    const locked = await attempt(
      { email: "ada@example.com", password: "correct-horse" },
      base
    );
    expect(locked.ok).toBe(false);
    if (locked.ok) return;
    expect(locked.reason).toBe("rate_limited");
    expect(typeof locked.resetAt).toBe("number");
  });

  test("provider hooks override resolution and verification", async () => {
    const store = createMemorySessionStore();
    const users = await userStore();
    const result = await attempt(
      { email: "anyone", password: "anything" },
      options(store, users, {
        resolveUser: () => ({ id: "custom", password: "stored" }),
        verify: (presented, stored) =>
          presented === "anything" && stored === "stored",
      })
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.user.id).toBe("custom");
  });
});

describe("login / logout", () => {
  test("login establishes a session without verification", async () => {
    const store = createMemorySessionStore();
    const result = await login(
      { id: "u9" },
      options(store, createMemoryUserStore())
    );
    expect(result.ok).toBe(true);
    expect(result.session.userId).toBe("u9");
    expect(result.setCookie).toContain("kwiva_session=");
  });

  test("login rotates a previous session id", async () => {
    const store = createMemorySessionStore();
    const users = createMemoryUserStore();
    const first = await login({ id: "u9" }, options(store, users));
    const second = await login(
      { id: "u9" },
      { ...options(store, users), previousSessionId: first.session.id }
    );
    expect(second.session.id).not.toBe(first.session.id);
    expect(await store.get(first.session.id)).toBeNull();
    expect(await store.get(second.session.id)).not.toBeNull();
  });

  test("logout destroys the record and returns clear-cookie headers", async () => {
    const store = createMemorySessionStore();
    const users = createMemoryUserStore();
    const loggedIn = await login({ id: "u9" }, options(store, users));
    const sessionOpts: SessionOptions = {
      secret: SECRET,
      store,
    };
    const cleared = await logout(loggedIn.session.id, sessionOpts);
    expect(await store.get(loggedIn.session.id)).toBeNull();
    expect(cleared.setCookie).toContain("kwiva_session=;");
    expect(cleared.setCookie).toContain("1970");
    expect(cleared.rememberCookie).toContain("kwiva_remember=;");
  });
});

describe("clientIp", () => {
  const spoofed = new Request("http://x", {
    headers: {
      "x-forwarded-for": "1.1.1.1, 2.2.2.2",
      "x-real-ip": "3.3.3.3",
    },
  });

  test("ignores proxy headers unless trustProxy opts in", () => {
    expect(clientIp(spoofed)).toBe("unknown");
    expect(clientIp(spoofed, false)).toBe("unknown");
    expect(clientIp(new Request("http://x"))).toBe("unknown");
  });

  test("trustProxy true uses the first forwarded hop, then X-Real-Ip", () => {
    expect(clientIp(spoofed, true)).toBe("1.1.1.1");
    expect(
      clientIp(
        new Request("http://x", { headers: { "x-real-ip": "3.3.3.3" } }),
        true
      )
    ).toBe("3.3.3.3");
  });

  test("numeric trustProxy strips trusted hops from the right", () => {
    expect(clientIp(spoofed, 1)).toBe("2.2.2.2");
    expect(clientIp(spoofed, 2)).toBe("1.1.1.1");
    expect(clientIp(spoofed, 9)).toBe("1.1.1.1");
  });
});
