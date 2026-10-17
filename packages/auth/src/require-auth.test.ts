// requireAuth — allow + 401 paths through a real bootApp server.

import { describe, expect, test } from "bun:test";

import {
  createAppContext,
  createLogger,
  type AppContext,
  type User,
} from "@kwiva/core";
import { bootApp, createServer, defineController } from "@kwiva/http";

import { requireAuth, type RequireAuthOptions } from "./require-auth";
import { definePolicy } from "./define-policy";
import {
  commitSession,
  createMemorySessionStore,
  createMemoryUserStore,
  createSession,
  type SessionStore,
  type UserStore,
} from "./session";

const SECRET = "test-secret-32-chars-minimum-here!";
const USER: User = { id: "u1", email: "ada@example.com" };

function appCtxWith(config: Record<string, unknown>): AppContext {
  return createAppContext(
    config as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

async function bootProtected(
  authOptions: RequireAuthOptions,
  config: Record<string, unknown> = { app: { name: "kwiva" } }
) {
  const controller = defineController({
    routes: (api) => {
      api.get("/me", {
        middleware: [requireAuth(authOptions)],
        handler: (ctx) => ({ user: ctx.user, session: ctx.session }),
      });
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: appCtxWith(config),
    controllers: [{ name: "MeController", controller }],
  });
  return server;
}

function authed(
  store: SessionStore,
  users: UserStore = createMemoryUserStore([USER])
): RequireAuthOptions {
  return { secret: SECRET, maxAge: 3600, store, users };
}

async function cookieFor(store: SessionStore): Promise<string> {
  const session = await createSession(USER, {
    secret: SECRET,
    maxAge: 3600,
    store,
  });
  const setCookie = commitSession(session, { secret: SECRET, store });
  return (setCookie.split(";")[0] ?? "").trim();
}

describe("requireAuth", () => {
  test("allows a valid session and attaches user + session", async () => {
    const store = createMemorySessionStore();
    const server = await bootProtected(authed(store));
    const res = await server.handle(
      new Request("http://localhost/me", {
        headers: { cookie: await cookieFor(store) },
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      user: User;
      session: { id: string; userId: string };
    };
    expect(body.user.id).toBe("u1");
    expect(body.user.email).toBe("ada@example.com");
    expect(body.session.userId).toBe("u1");
  });

  test("attaches minimal { id } user without a user store", async () => {
    const store = createMemorySessionStore();
    const server = await bootProtected({ secret: SECRET, store });
    const res = await server.handle(
      new Request("http://localhost/me", {
        headers: { cookie: await cookieFor(store) },
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: User };
    expect(body.user).toEqual({ id: "u1" });
  });

  test("401 without a session cookie", async () => {
    const server = await bootProtected(authed(createMemorySessionStore()));
    const res = await server.handle(new Request("http://localhost/me"));
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  test("401 for tampered cookies and unknown sessions", async () => {
    const store = createMemorySessionStore();
    const server = await bootProtected(authed(store));
    const cookie = await cookieFor(store);
    for (const bad of [`${cookie}x`, "kwiva_session=nope", "kwiva_session="]) {
      const res = await server.handle(
        new Request("http://localhost/me", { headers: { cookie: bad } })
      );
      expect(res.status).toBe(401);
    }
  });

  test("401 for expired sessions", async () => {
    const store = createMemorySessionStore();
    const session = await createSession(USER, {
      secret: SECRET,
      maxAge: 10,
      store,
      now: () => Date.now() - 60_000,
    });
    const setCookie = commitSession(session, { secret: SECRET, store });
    const server = await bootProtected(authed(store));
    const res = await server.handle(
      new Request("http://localhost/me", {
        headers: { cookie: (setCookie.split(";")[0] ?? "").trim() },
      })
    );
    expect(res.status).toBe(401);
  });

  test("401 when the user no longer resolves", async () => {
    const store = createMemorySessionStore();
    const server = await bootProtected({
      secret: SECRET,
      store,
      users: createMemoryUserStore([]),
    });
    const res = await server.handle(
      new Request("http://localhost/me", {
        headers: { cookie: await cookieFor(store) },
      })
    );
    expect(res.status).toBe(401);
  });

  test("falls back to the config auth section for the secret", async () => {
    const store = createMemorySessionStore();
    const server = await bootProtected(
      { store },
      {
        app: { name: "kwiva" },
        auth: { providers: [], session: { secret: SECRET, maxAge: 3600 } },
      }
    );
    const res = await server.handle(
      new Request("http://localhost/me", {
        headers: { cookie: await cookieFor(store) },
      })
    );
    expect(res.status).toBe(200);
  });

  test("attaches ctx.can and establishes the ambient scope", async () => {
    const PostPolicy = definePolicy({
      manage: (user: User, post: { authorId: string }) =>
        user.id === post.authorId,
    });
    const store = createMemorySessionStore();
    const controller = defineController({
      routes: (api) => {
        api.get("/can", {
          middleware: [
            requireAuth({
              ...authed(store),
              policies: { posts: PostPolicy },
            }),
          ],
          handler: (ctx) => ({
            viaCtx: ctx.can?.("posts.manage", { authorId: "u1" }) ?? null,
            viaCtxDenied:
              ctx.can?.("posts.manage", { authorId: "other" }) ?? null,
            viaCtxUnknown: ctx.can?.("nope.view", {}) ?? null,
          }),
        });
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: appCtxWith({ app: { name: "kwiva" } }),
      controllers: [{ name: "CanController", controller }],
    });
    const res = await server.handle(
      new Request("http://localhost/can", {
        headers: { cookie: await cookieFor(store) },
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      viaCtx: true,
      viaCtxDenied: false,
      viaCtxUnknown: false,
    });
  });

  test("ambient authorize resolves inside the requireAuth scope", async () => {
    const PostPolicy = definePolicy({
      manage: (user: User, post: { authorId: string }) =>
        user.id === post.authorId,
    });
    const { authorize } = await import("./abilities");
    const store = createMemorySessionStore();
    const controller = defineController({
      routes: (api) => {
        api.get("/scoped", {
          middleware: [
            requireAuth({
              ...authed(store),
              policies: { posts: PostPolicy },
            }),
          ],
          handler: () => {
            authorize("posts.manage", { authorId: "u1" });
            return { ok: true };
          },
        });
        api.get("/scoped-deny", {
          middleware: [
            requireAuth({
              ...authed(store),
              policies: { posts: PostPolicy },
            }),
          ],
          handler: () => {
            authorize("posts.manage", { authorId: "other" });
            return { ok: true };
          },
        });
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: appCtxWith({ app: { name: "kwiva" } }),
      controllers: [{ name: "ScopedController", controller }],
    });
    const cookie = await cookieFor(store);
    const ok = await server.handle(
      new Request("http://localhost/scoped", { headers: { cookie } })
    );
    expect(ok.status).toBe(200);
    const denied = await server.handle(
      new Request("http://localhost/scoped-deny", { headers: { cookie } })
    );
    expect(denied.status).toBe(403);
    const body = (await denied.json()) as { error: { code: string } };
    expect(body.error.code).toBe("FORBIDDEN");
  });
});
