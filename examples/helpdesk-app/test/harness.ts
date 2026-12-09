// Hermetic test harness: fresh PGLite per test file, memory mail/transport,
// temporary storage, and explicit reset of every runtime the boot touched.
//
// Authentication is exercised through the real `requireAuth` middleware with a
// fake Better Auth instance: sessions are seeded by looking up the demo user in
// the app's own user table, so no BA schema is needed in the example.

import type { BetterAuthInstance } from "@kwiva/auth";
import type { User } from "@kwiva/core";
import { closeDatabase, resetRegistry } from "@kwiva/data";
import { resetChannels, resetHub } from "@kwiva/http";
import { resetTransport } from "@kwiva/mail";
import { resetStorage } from "@kwiva/storage";
import { createHelpdeskServer, type HelpdeskServer } from "../bootstrap/server";
import { User as UserModel } from "../src/app/models/user";
import { seedDemo } from "../src/database/seeders/demo-seeder";

export interface Booted {
  readonly app: HelpdeskServer;
  readonly seed: () => Promise<void>;
}

export const SESSION_COOKIE = "kwiva_session";

const usersBySession = new Map<string, User>();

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

/** Boot the app in memory. */
export async function boot(): Promise<Booted> {
  const app = await createHelpdeskServer({ authInstance: fakeAuthInstance() });
  return { app, seed: () => seedDemo() };
}

/** Send a request through the real HTTP server. */
export function request(
  app: HelpdeskServer,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  return app.server.handle(new Request(`http://localhost${path}`, init));
}

/** Seed a session cookie for an app user (call after `seed()`). */
export async function login(email: string): Promise<string> {
  const row = await UserModel.where((f) => f.email, email).first();
  if (row === null) throw new Error(`no seeded user ${email}`);
  const user: User = { id: row.id, email: row.email, name: row.name };
  usersBySession.set(row.id, user);
  return `${SESSION_COOKIE}=${row.id}`;
}

/** Reset process-wide state after each test. */
export async function teardown(app: HelpdeskServer): Promise<void> {
  usersBySession.clear();
  await app.dispose();
  await closeDatabase().catch(() => undefined);
  resetRegistry();
  resetTransport();
  resetStorage();
  resetChannels();
  resetHub();
}
