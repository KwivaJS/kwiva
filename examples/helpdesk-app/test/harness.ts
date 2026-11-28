// Hermetic test harness: fresh PGLite per test file, memory mail/transport,
// temporary storage, and explicit reset of every runtime the boot touched.

import { closeDatabase, resetRegistry } from "@kwiva/data";
import { resetChannels, resetHub } from "@kwiva/http";
import { resetTransport } from "@kwiva/mail";
import { resetStorage } from "@kwiva/storage";
import { createHelpdeskServer, type HelpdeskServer } from "../bootstrap/server";
import { seedDemo } from "../src/database/seeders/demo-seeder";

export interface Booted {
  readonly app: HelpdeskServer;
  readonly seed: () => Promise<void>;
}

/** Boot the app in memory. */
export async function boot(): Promise<Booted> {
  const app = await createHelpdeskServer();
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

/** Extract session cookies from a login response. */
export function sessionCookieOf(response: Response): string {
  const headers =
    (
      response.headers as unknown as { getSetCookie?: () => string[] }
    ).getSetCookie?.() ?? [];
  return headers
    .filter((header) => header.startsWith("kwiva_session="))
    .map((header) => header.split(";")[0] ?? "")
    .join("; ");
}

/** Reset process-wide state after each test. */
export async function teardown(app: HelpdeskServer): Promise<void> {
  await app.dispose();
  await closeDatabase().catch(() => undefined);
  resetRegistry();
  resetTransport();
  resetStorage();
  resetChannels();
  resetHub();
}
