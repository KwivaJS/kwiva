// createAuthController — login/logout/register endpoints over HTTP.

import { describe, expect, test } from "bun:test";

import {
  createAppContext,
  createLogger,
  type AppContext,
  type User,
} from "@kwiva/core";
import { bootApp, createServer } from "@kwiva/http";

import { createAuthController, type AuthControllerOptions } from "./controller";
import { createRateLimiter } from "./login";
import {
  createMemorySessionStore,
  createMemoryUserStore,
  hashPassword,
  type SessionStore,
} from "./session";

const SECRET = "test-secret-32-chars-minimum-here!";

function appCtx(): AppContext {
  return createAppContext(
    { app: { name: "kwiva" } } as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

async function bootAuth(options: AuthControllerOptions) {
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: appCtx(),
    controllers: [
      { name: "AuthController", controller: createAuthController(options) },
    ],
  });
  return server;
}

async function seededStore(): Promise<{
  store: SessionStore;
  users: ReturnType<typeof createMemoryUserStore>;
}> {
  const store = createMemorySessionStore();
  const users = createMemoryUserStore([
    {
      id: "u1",
      email: "ada@example.com",
      password: await hashPassword("correct-horse"),
    },
  ]);
  return { store, users };
}

function post(path: string, body: unknown, cookie?: string): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cookie !== undefined ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function setCookies(res: Response): string[] {
  return res.headers.getSetCookie();
}

describe("POST /auth/login", () => {
  test("valid credentials return the user + session cookies", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      loginRateLimit: null,
    });
    const res = await server.handle(
      post("/auth/login", {
        email: "ada@example.com",
        password: "correct-horse",
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: User; session: { id: string } };
    expect(body.user.id).toBe("u1");
    expect(typeof body.session.id).toBe("string");
    const cookies = setCookies(res);
    expect(cookies.some((c) => c.startsWith("kwiva_session="))).toBe(true);
  });

  test("remember-me sets both cookies", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      loginRateLimit: null,
    });
    const res = await server.handle(
      post("/auth/login", {
        email: "ada@example.com",
        password: "correct-horse",
        remember: true,
      })
    );
    expect(res.status).toBe(200);
    const cookies = setCookies(res);
    expect(cookies.some((c) => c.startsWith("kwiva_session="))).toBe(true);
    expect(cookies.some((c) => c.startsWith("kwiva_remember="))).toBe(true);
  });

  test("invalid credentials return 401 without revealing which part", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      loginRateLimit: null,
    });
    for (const body of [
      { email: "ada@example.com", password: "wrong" },
      { email: "nobody@example.com", password: "correct-horse" },
    ]) {
      const res = await server.handle(post("/auth/login", body));
      expect(res.status).toBe(401);
      const payload = (await res.json()) as { error: { code: string } };
      expect(payload.error.code).toBe("UNAUTHORIZED");
    }
  });

  test("missing fields return 422", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      loginRateLimit: null,
    });
    const res = await server.handle(post("/auth/login", { email: "a@b.c" }));
    expect(res.status).toBe(422);
  });

  test("rate limiting returns 429 after the window fills", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      loginRateLimit: { max: 1, windowMs: 60_000 },
    });
    const bad = post("/auth/login", {
      email: "ada@example.com",
      password: "wrong",
    });
    expect((await server.handle(bad)).status).toBe(401);
    const locked = await server.handle(
      post("/auth/login", {
        email: "ada@example.com",
        password: "correct-horse",
      })
    );
    expect(locked.status).toBe(429);
  });

  test("spoofed proxy headers cannot rotate the lockout key by default", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      limiter: createRateLimiter(),
      loginRateLimit: { max: 1, windowMs: 60_000 },
    });
    const spoofed = (ip: string) =>
      new Request("http://localhost/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({
          email: "ada@example.com",
          password: "wrong",
        }),
      });
    expect((await server.handle(spoofed("1.1.1.1"))).status).toBe(401);
    expect((await server.handle(spoofed("2.2.2.2"))).status).toBe(429);
  });

  test("trustProxy true gives distinct sources distinct buckets", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      trustProxy: true,
      limiter: createRateLimiter(),
      loginRateLimit: { max: 1, windowMs: 60_000 },
    });
    const from = (ip: string) =>
      new Request("http://localhost/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({
          email: "ada@example.com",
          password: "wrong",
        }),
      });
    expect((await server.handle(from("1.1.1.1"))).status).toBe(401);
    expect((await server.handle(from("2.2.2.2"))).status).toBe(401);
    expect((await server.handle(from("1.1.1.1"))).status).toBe(429);
  });
});

describe("POST /auth/logout", () => {
  test("destroys the session and clears both cookies", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      loginRateLimit: null,
    });
    const loggedIn = await server.handle(
      post("/auth/login", {
        email: "ada@example.com",
        password: "correct-horse",
        remember: true,
      })
    );
    const cookie = setCookies(loggedIn)
      .map((c) => (c.split(";")[0] ?? "").trim())
      .join("; ");
    const res = await server.handle(post("/auth/logout", {}, cookie));
    expect(res.status).toBe(200);
    const cleared = setCookies(res);
    expect(cleared.some((c) => c.includes("1970"))).toBe(true);
    expect(cleared.length).toBe(2);
  });

  test("requires authentication", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      loginRateLimit: null,
    });
    const res = await server.handle(post("/auth/logout", {}));
    expect(res.status).toBe(401);
  });
});

describe("POST /auth/register", () => {
  test("creates the user, hashes the password, and logs in", async () => {
    const store = createMemorySessionStore();
    const created: Array<{ email: string; password: string }> = [];
    const server = await bootAuth({
      secret: SECRET,
      store,
      users: createMemoryUserStore(),
      loginRateLimit: null,
      register: {
        createUser: (input) => {
          created.push(input);
          return { id: "u2", email: input.email, password: input.password };
        },
      },
    });
    const res = await server.handle(
      post("/auth/register", {
        email: "grace@example.com",
        password: "long-enough",
      })
    );
    expect(res.status).toBe(201);
    expect(created.length).toBe(1);
    expect(created[0]?.password.startsWith("scrypt$")).toBe(true);
    const body = (await res.json()) as { user: User };
    expect(body.user.email).toBe("grace@example.com");
    expect(setCookies(res).some((c) => c.startsWith("kwiva_session="))).toBe(
      true
    );
  });

  test("short passwords and bad emails return 422", async () => {
    const store = createMemorySessionStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users: createMemoryUserStore(),
      loginRateLimit: null,
      register: {
        createUser: (input) => ({ id: "x", ...input }),
      },
    });
    const res = await server.handle(
      post("/auth/register", { email: "nope", password: "short" })
    );
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { fields: object } };
    expect(body.error.fields).toEqual({
      email: ["must be a valid email address"],
      password: ["must be at least 8 characters"],
    });
  });

  test("unconfigured registration returns 500", async () => {
    const { store, users } = await seededStore();
    const server = await bootAuth({
      secret: SECRET,
      store,
      users,
      loginRateLimit: null,
    });
    const res = await server.handle(
      post("/auth/register", {
        email: "grace@example.com",
        password: "long-enough",
      })
    );
    expect(res.status).toBe(500);
  });
});
