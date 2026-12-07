// Shared test harness for todo-app-m4-m7.
//
// Every test boots the real composition root (`createTodoServer`) in-memory:
// PGLite (no dataDir), the memory mail transport, an in-memory user/session
// store, and the discovered units. `teardown` reverses the global state the
// singletons hold so the next boot starts clean.

import { closeDatabase, resetRegistry } from "@kwiva/data";
import { resetHub } from "@kwiva/http";
import { resetTransport } from "@kwiva/mail";
import { createHttpHelpers } from "@kwiva/testing";

import { createTodoServer, type TodoServer } from "../src/bootstrap/server";
import { seedUser, type TodoUser } from "../src/app/auth/users";
import type { MemoryTransport } from "@kwiva/mail";

export const SESSION_COOKIE = "kwiva_session";
export const DEFAULT_PASSWORD = "secret-password";

export interface TestSession {
  readonly cookie: string;
  readonly user: TodoUser;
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
  return createTodoServer();
}

/** In-process HTTP verb helpers for a booted server (no listening port). */
export function httpFor(booted: TodoServer) {
  return createHttpHelpers((request: Request) => booted.server.handle(request));
}

/** Boot the app and sign a seeded user in over HTTP, returning its cookie. */
export async function bootWithUser(
  email = "owner@example.com",
  password = DEFAULT_PASSWORD
): Promise<{
  booted: TodoServer;
  session: TestSession;
  transport: MemoryTransport;
}> {
  const booted = await boot();
  const user = await seedUser(email, password);
  const response = await booted.server.handle(
    new Request("http://localhost/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    })
  );
  if (response.status !== 200) {
    throw new Error(`login failed with status ${String(response.status)}`);
  }
  await response.arrayBuffer().catch(() => undefined);
  const cookie = sessionCookieOf(response);
  if (cookie === "") throw new Error("login did not set a session cookie");
  return { booted, session: { cookie, user }, transport: booted.transport };
}

/** Log a user in against an already-booted server. */
export async function login(
  booted: TodoServer,
  email: string,
  password = DEFAULT_PASSWORD
): Promise<TestSession> {
  const user = await seedUser(email, password);
  const response = await booted.server.handle(
    new Request("http://localhost/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    })
  );
  if (response.status !== 200) {
    throw new Error(`login failed with status ${String(response.status)}`);
  }
  await response.arrayBuffer().catch(() => undefined);
  const cookie = sessionCookieOf(response);
  return { cookie, user };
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
  await closeDatabase();
  resetRegistry();
  resetTransport();
  resetHub();
}
