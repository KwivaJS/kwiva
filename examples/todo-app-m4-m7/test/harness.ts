// Shared test harness for todo-app-m4-m7.
//
// Every test boots the real composition root (`createTodoServer`) in-memory
// with a fake Better Auth instance: session resolution goes through the real
// `requireAuth` middleware, but the engine is replaced by a cookie-seeded
// lookup so no BA database schema is needed in the example.

import { resetDefaultRegistry, type BetterAuthInstance } from "@kwiva/auth";
import type { User } from "@kwiva/core";
import { closeDatabase, resetRegistry } from "@kwiva/data";
import { resetHub } from "@kwiva/http";
import { resetTransport } from "@kwiva/mail";
import { createHttpHelpers } from "@kwiva/testing";

import { createTodoServer, type TodoServer } from "../src/bootstrap/server";

export const SESSION_COOKIE = "kwiva_session";
export const DEFAULT_PASSWORD = "secret-password";

export interface TestSession {
  readonly cookie: string;
  readonly user: User;
}

const usersBySession = new Map<string, User>();

function seedUser(email: string, name?: string): User {
  const user: User = {
    id: crypto.randomUUID(),
    email,
    name: name ?? email.split("@")[0] ?? email,
  };
  usersBySession.set(user.id, user);
  return user;
}

/** Fake BA instance: resolves `kwiva_session=<user id>` from the cookie. */
function fakeAuthInstance(): BetterAuthInstance {
  return {
    handler: (): Promise<Response> =>
      Promise.resolve(new Response(null, { status: 404 })),
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const cookie = headers.get("cookie") ?? "";
        const match = new RegExp(`${SESSION_COOKIE}=([^;]+)`).exec(cookie);
        const user =
          match?.[1] === undefined ? undefined : usersBySession.get(match[1]);
        if (user === undefined) return null;
        return {
          user,
          session: {
            id: `session-${user.id}`,
            userId: user.id,
            expiresAt: new Date(Date.now() + 86_400_000),
          },
        };
      },
    },
  } as unknown as BetterAuthInstance;
}

/** Extract the `kwiva_session=…` pair(s) from a response's `Set-Cookie`. */
export function sessionCookieOf(response: Response): string {
  const headers =
    (
      response.headers as unknown as { getSetCookie?: () => string[] }
    ).getSetCookie?.() ?? [];
  return headers
    .filter((header) => header.startsWith(`${SESSION_COOKIE}=`))
    .map((header) => header.split(";")[0] ?? "")
    .join("; ");
}

/** Boot the app (no listeners started beyond the discovered ones). */
export async function boot(): Promise<TodoServer> {
  return createTodoServer({ authInstance: fakeAuthInstance() });
}

/** In-process HTTP verb helpers for a booted server (no listening port). */
export function httpFor(booted: TodoServer) {
  return createHttpHelpers((request: Request) => booted.server.handle(request));
}

/** Boot the app and seed a signed-in user, returning its cookie. */
export async function bootWithUser(email = "owner@example.com"): Promise<{
  booted: TodoServer;
  session: TestSession;
  transport: TodoServer["transport"];
}> {
  const booted = await boot();
  const session = seedSession(email);
  return { booted, session, transport: booted.transport };
}

/** Seed another user on an already-booted server. */
export function login(booted: TodoServer, email: string): TestSession {
  void booted;
  return seedSession(email);
}

function seedSession(email: string): TestSession {
  const user = seedUser(email);
  return { cookie: `${SESSION_COOKIE}=${user.id}`, user };
}

/** Merge a session cookie into request init. */
export function authed(
  init: RequestInit = {},
  session: TestSession | { cookie: string }
): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("cookie", session.cookie);
  return { ...init, headers };
}

/** Per-test global reset (call in `finally`). */
export async function teardown(): Promise<void> {
  usersBySession.clear();
  resetDefaultRegistry();
  await closeDatabase();
  resetRegistry();
  resetTransport();
  resetHub();
}
