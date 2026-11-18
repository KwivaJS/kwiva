// guestOnly — anonymous proceeds, authenticated short-circuits.

import { describe, expect, test } from "bun:test";

import {
  createAppContext,
  createLogger,
  type AppContext,
  type User,
} from "@kwiva/core";
import { bootApp, createServer, defineController } from "@kwiva/http";

import { guestOnly, type GuestOnlyOptions } from "./middleware";
import {
  commitSession,
  createMemorySessionStore,
  createMemoryUserStore,
  createSession,
  type SessionStore,
} from "./session";

const SECRET = "test-secret-32-chars-minimum-here!";
const USER: User = { id: "u1", email: "ada@example.com" };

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

async function bootGuest(options: GuestOnlyOptions, store: SessionStore) {
  const controller = defineController({
    routes: (api) => {
      api.get("/login", {
        middleware: [guestOnly({ secret: SECRET, store, ...options })],
        handler: (ctx) => ({ user: ctx.user, session: ctx.session }),
      });
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: appCtx(),
    controllers: [{ name: "LoginController", controller }],
  });
  return server;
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

describe("guestOnly", () => {
  test("anonymous requests proceed with null identity", async () => {
    const server = await bootGuest({}, createMemorySessionStore());
    const res = await server.handle(new Request("http://localhost/login"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: null, session: null });
  });

  test("authenticated API calls short-circuit to 409", async () => {
    const store = createMemorySessionStore();
    const server = await bootGuest(
      { users: createMemoryUserStore([USER]) },
      store
    );
    const res = await server.handle(
      new Request("http://localhost/login", {
        headers: { cookie: await cookieFor(store) },
      })
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("CONFLICT");
  });

  test("authenticated page flows redirect when redirectTo is set", async () => {
    const store = createMemorySessionStore();
    const server = await bootGuest({ redirectTo: "/home" }, store);
    const res = await server.handle(
      new Request("http://localhost/login", {
        headers: { cookie: await cookieFor(store) },
      })
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/home");
  });

  test("stale sessions (unknown user) proceed as anonymous", async () => {
    const store = createMemorySessionStore();
    const server = await bootGuest({ users: createMemoryUserStore([]) }, store);
    const res = await server.handle(
      new Request("http://localhost/login", {
        headers: { cookie: await cookieFor(store) },
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: null, session: null });
  });
});
