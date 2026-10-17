// Session lifecycle — create/get/refresh/destroy, expiry, tampered
// cookies, cookie headers, password hashing, memory stores.

import { describe, expect, test } from "bun:test";

import type { Session, User } from "@kwiva/core";

import {
  commitRememberCookie,
  commitSession,
  createMemorySessionStore,
  createMemoryUserStore,
  createSession,
  createSessionManager,
  DEFAULT_REMEMBER_COOKIE,
  DEFAULT_SESSION_COOKIE,
  destroyRememberCookie,
  destroySession,
  destroySessionCookie,
  getSession,
  hashPassword,
  refreshSession,
  resolveRememberCookie,
  resolveSessionCookie,
  rotateSession,
  verifyPassword,
  type SessionOptions,
} from "./session";

const SECRET = "test-secret-32-chars-minimum-here!";
const USER: User = { id: "u1", email: "ada@example.com" };

function options(overrides: Partial<SessionOptions> = {}): SessionOptions {
  return {
    secret: SECRET,
    maxAge: 3600,
    store: createMemorySessionStore(),
    ...overrides,
  };
}

/** Build a request carrying the session cookie from a Set-Cookie header. */
function requestWith(setCookie: string): Request {
  const pair = setCookie.split(";")[0] ?? "";
  return new Request("http://localhost/", { headers: { cookie: pair } });
}

describe("session lifecycle", () => {
  test("create → commit → get round-trips the session", async () => {
    const opts = options();
    const session = await createSession(USER, opts);
    expect(session.userId).toBe("u1");
    expect(session.expiresAt).toBeGreaterThan(Date.now());

    const header = commitSession(session, opts);
    expect(header).toContain(`${DEFAULT_SESSION_COOKIE.name}=`);
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Lax");
    expect(header).toContain("Path=/");
    expect(header).toContain("Max-Age=3600");
    expect(header).not.toContain("Secure");

    const found = await getSession(requestWith(header), opts);
    expect(found).toEqual(session);
  });

  test("get returns null without a cookie", async () => {
    const found = await getSession(new Request("http://localhost/"), options());
    expect(found).toBeNull();
  });

  test("get returns null for tampered cookies", async () => {
    const opts = options();
    const session = await createSession(USER, opts);
    const header = commitSession(session, opts);
    const pair = header.split(";")[0] ?? "";
    const tampered = `${pair.slice(0, -1)}x`;
    const found = await getSession(
      new Request("http://localhost/", { headers: { cookie: tampered } }),
      opts
    );
    expect(found).toBeNull();
  });

  test("get returns null for unknown ids and wrong secrets", async () => {
    const opts = options();
    const session = await createSession(USER, opts);
    const header = commitSession(session, opts);
    const req = requestWith(header);
    // Unknown id: fresh store, same secret.
    expect(await getSession(req, options())).toBeNull();
    // Wrong secret: same store, different secret.
    expect(
      await getSession(
        req,
        options({ secret: "other-secret", store: opts.store })
      )
    ).toBeNull();
  });

  test("expired sessions resolve to null and are deleted", async () => {
    let now = 1_000_000;
    const opts = options({ now: () => now, store: createMemorySessionStore() });
    const session = await createSession(USER, opts);
    now += 3600 * 1000 + 1;
    expect(
      await getSession(requestWith(commitSession(session, opts)), opts)
    ).toBeNull();
    expect(await opts.store.get(session.id)).toBeNull();
  });

  test("refresh slides expiry; unknown/expired refresh to null", async () => {
    let now = 1_000_000;
    const opts = options({ now: () => now });
    const session = await createSession(USER, opts);
    now += 1000;
    const refreshed = await refreshSession(session.id, opts);
    expect(refreshed?.expiresAt).toBe(now + 3600 * 1000);
    expect(await refreshSession("nope", opts)).toBeNull();
    now += 3600 * 1000 + 1;
    expect(await refreshSession(session.id, opts)).toBeNull();
  });

  test("destroy removes the record", async () => {
    const opts = options();
    const session = await createSession(USER, opts);
    await destroySession(session.id, opts);
    expect(
      await getSession(requestWith(commitSession(session, opts)), opts)
    ).toBeNull();
  });

  test("destroySessionCookie clears with Max-Age=0", () => {
    const header = destroySessionCookie();
    expect(header).toContain(`${DEFAULT_SESSION_COOKIE.name}=;`);
    expect(header).toContain("Max-Age=0");
    expect(header).toContain("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  });

  test("secure + custom cookie options serialize", async () => {
    const opts = options({
      cookie: { name: "app_session", secure: true, sameSite: "strict" },
    });
    const session = await createSession(USER, opts);
    const header = commitSession(session, opts);
    expect(header).toContain("app_session=");
    expect(header).toContain("Secure");
    expect(header).toContain("SameSite=Strict");
    expect(await getSession(requestWith(header), opts)).toEqual(session);
  });
});

describe("session manager", () => {
  test("bound methods share options", async () => {
    const manager = createSessionManager(options());
    const session: Session = await manager.createSession(USER);
    const header = manager.commitSession(session);
    expect(await manager.getSession(requestWith(header))).toEqual(session);
    expect((await manager.refreshSession(session.id))?.id).toBe(session.id);
    await manager.destroySession(session.id);
    expect(await manager.getSession(requestWith(header))).toBeNull();
    expect(manager.destroySessionCookie()).toContain("Max-Age=0");
  });

  test("manager rotates and commits remember cookies", async () => {
    const manager = createSessionManager(options());
    const session = await manager.createSession(USER);
    const rotated = await manager.rotateSession(session.id);
    expect(rotated?.id).not.toBe(session.id);
    expect(manager.commitRememberCookie(session)).toContain("kwiva_remember=");
    expect(manager.destroyRememberCookie()).toContain("Max-Age=0");
  });
});

describe("session rotation", () => {
  test("rotateSession swaps the id and deletes the old record", async () => {
    const opts = options();
    const session = await createSession(USER, opts);
    const rotated = await rotateSession(session.id, opts);
    expect(rotated).not.toBeNull();
    expect(rotated?.id).not.toBe(session.id);
    expect(rotated?.userId).toBe("u1");
    expect(await opts.store.get(session.id)).toBeNull();
    expect(await opts.store.get(rotated?.id ?? "")).not.toBeNull();
  });

  test("rotation preserves the remember flag by default", async () => {
    const opts = options({ remember: true, rememberMaxAge: 999 });
    const session = await createSession(USER, opts);
    expect(session.remember).toBe(true);
    const rotated = await rotateSession(session.id, opts);
    expect(rotated?.remember).toBe(true);
    // Explicit override drops it.
    const plain = await rotateSession(rotated?.id ?? "", {
      ...opts,
      remember: false,
    });
    expect(plain?.remember).toBeUndefined();
  });

  test("rotation of unknown or expired ids returns null", async () => {
    const opts = options();
    expect(await rotateSession("missing", opts)).toBeNull();
    const session = await createSession(USER, opts);
    const expired = await rotateSession(session.id, {
      ...opts,
      now: () => Date.now() + 10_000_000,
    });
    expect(expired).toBeNull();
    expect(await opts.store.get(session.id)).toBeNull();
  });
});

describe("remember-me", () => {
  test("remember sessions commit under the remember cookie", async () => {
    const opts = options({ remember: true, rememberMaxAge: 999 });
    const session = await createSession(USER, opts);
    expect(session.remember).toBe(true);
    const header = commitRememberCookie(session, opts);
    expect(header).toContain(`${DEFAULT_REMEMBER_COOKIE.name}=`);
    expect(header).toContain("Max-Age=999");
    expect(resolveRememberCookie()).toEqual(DEFAULT_REMEMBER_COOKIE);
  });

  test("getSession falls back to the remember cookie", async () => {
    const opts = options();
    const session = await createSession(USER, { ...opts, remember: true });
    const header = commitRememberCookie(session, opts);
    expect(await getSession(requestWith(header), opts)).toEqual(session);
  });

  test("honorRemember: false ignores the remember cookie", async () => {
    const opts = options({ honorRemember: false });
    const session = await createSession(USER, { ...opts, remember: true });
    const header = commitRememberCookie(session, opts);
    expect(await getSession(requestWith(header), opts)).toBeNull();
  });

  test("destroyRememberCookie clears the remember cookie", () => {
    expect(destroyRememberCookie()).toContain("kwiva_remember=;");
  });
});

describe("password hashing", () => {
  test("hash → verify round-trips; wrong password fails", async () => {
    const hash = await hashPassword("correct-horse");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct-horse", hash)).toBe(true);
    expect(await verifyPassword("wrong-horse", hash)).toBe(false);
  });

  test("salts differ across hashes", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  test("malformed hashes verify as false", async () => {
    for (const bad of ["", "nope", "scrypt$only", "bcrypt$salt$hash"]) {
      expect(await verifyPassword("x", bad)).toBe(false);
    }
  });
});

describe("stores", () => {
  test("memory user store finds by id and email", async () => {
    const users = createMemoryUserStore([USER]);
    expect(await users.findById("u1")).toEqual(USER);
    expect(await users.findById("missing")).toBeNull();
    expect(await users.findByEmail("ada@example.com")).toEqual(USER);
    expect(await users.findByEmail("nobody@example.com")).toBeNull();
  });

  test("resolveSessionCookie merges over defaults", () => {
    expect(resolveSessionCookie()).toEqual(DEFAULT_SESSION_COOKIE);
    expect(resolveSessionCookie({ name: "x" }).name).toBe("x");
    expect(resolveSessionCookie({ name: "x" }).httpOnly).toBe(true);
  });
});
