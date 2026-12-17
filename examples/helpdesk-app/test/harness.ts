// Hermetic test harness: fresh PGLite per test file, memory mail/transport,
// temporary storage, and explicit reset of every runtime the boot touched.
//
// Authentication is exercised through the real `requireAuth` middleware with a
// fake Better Auth instance: sessions are seeded by looking up the demo user in
// the app's own user table, so no BA schema is needed in the example.
//
// Everything app-specific (migrations, auth, MCP, event context, page
// middleware) is declared in `src/bootstrap/app.ts`; the harness only boots it.

import type { AuthInstance } from "@kwivajs/auth";
import { resetAudit } from "@kwivajs/audit";
import type { User } from "@kwivajs/core";
import { closeDatabase } from "@kwivajs/data";
import { resetChannels, resetHub } from "@kwivajs/http";
import { resetTransport } from "@kwivajs/mail";
import { resetStorage } from "@kwivajs/storage";
import { bootAppFromRoot, type BootedRoot } from "@kwivajs/testing/boot";
import { fileURLToPath } from "node:url";

import type { AssetManifest } from "@kwivajs/ui";
import { User as UserModel } from "../src/modules/workspace/models/user";
import { seedDemo } from "../src/database/seeders/demo-seeder";

export const APP_ROOT = fileURLToPath(new URL("../", import.meta.url));

export interface Booted {
  readonly app: BootedRoot;
  readonly seed: () => Promise<void>;
}

export const SESSION_COOKIE = "kwiva_session";

const usersBySession = new Map<string, User>();

function fakeAuthInstance(): AuthInstance {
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
  } as unknown as AuthInstance;
}

/** Boot the real app without listening (same seam as `kwiva dev`). */
export function bootServer(
  options: {
    readonly authInstance?: AuthInstance;
    readonly assets?: AssetManifest;
  } = {}
): Promise<BootedRoot> {
  return bootAppFromRoot({
    root: APP_ROOT,
    mountModelRoutes: true,
    enforceAutoRestPermissions: true,
    ...(options.authInstance === undefined
      ? {}
      : { authInstance: options.authInstance }),
    ...(options.assets === undefined ? {} : { assets: options.assets }),
  });
}

/** Boot the app in memory with a fake Better Auth session resolver. */
export async function boot(): Promise<Booted> {
  const app = await bootServer({ authInstance: fakeAuthInstance() });
  return { app, seed: () => seedDemo() };
}

/** Send a request through the real HTTP server. */
export function request(
  app: BootedRoot,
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
export async function teardown(app: BootedRoot): Promise<void> {
  usersBySession.clear();
  await app.shutdown();
  await closeDatabase().catch(() => undefined);
  // The model registry is intentionally NOT reset: Panel and audit cache
  // their model units per process, and clearing bound names would leave the
  // next test file's boot with unbound cached models. Each boot rediscovers
  // and rebinds the app's own models, so the registry stays consistent.
  resetTransport();
  resetStorage();
  resetChannels();
  resetHub();
  resetAudit();
}
