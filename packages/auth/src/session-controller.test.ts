// sessionController — GET /session → { user, session } or 401.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger, type User } from "@kwiva/core";
import { bootApp, createServer } from "@kwiva/http";

import {
  createSessionController,
  sessionController,
} from "./session-controller";
import {
  commitSession,
  createMemorySessionStore,
  createMemoryUserStore,
  createSession,
} from "./session";

const SECRET = "test-secret-32-chars-minimum-here!";
const USER: User = { id: "u1", email: "ada@example.com" };

describe("sessionController", () => {
  test("401 without a session", async () => {
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: createAppContext(
        { app: { name: "kwiva" } } as never,
        {},
        {},
        {},
        {},
        createLogger({ level: "error" })
      ),
      controllers: [
        {
          name: "SessionController",
          controller: createSessionController({
            secret: SECRET,
            store: createMemorySessionStore(),
          }),
        },
      ],
    });
    const res = await server.handle(new Request("http://localhost/session"));
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  test("200 with { user, session } for a valid session", async () => {
    const store = createMemorySessionStore();
    const session = await createSession(USER, {
      secret: SECRET,
      maxAge: 3600,
      store,
    });
    const setCookie = commitSession(session, { secret: SECRET, store });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: createAppContext(
        { app: { name: "kwiva" } } as never,
        {},
        {},
        {},
        {},
        createLogger({ level: "error" })
      ),
      controllers: [
        {
          name: "SessionController",
          controller: createSessionController({
            secret: SECRET,
            store,
            users: createMemoryUserStore([USER]),
          }),
        },
      ],
    });
    const res = await server.handle(
      new Request("http://localhost/session", {
        headers: { cookie: (setCookie.split(";")[0] ?? "").trim() },
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: User; session: { id: string } };
    expect(body.user).toEqual(USER);
    expect(body.session.id).toBe(session.id);
  });

  test("zero-arg sessionController mounts GET /session", () => {
    expect(sessionController.routes.length).toBe(1);
    expect(sessionController.routes[0]?.method).toBe("GET");
    expect(sessionController.routes[0]?.fullPath).toBe("/session");
  });
});
