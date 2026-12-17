import type { BootedRoot } from "@kwivajs/testing/boot";
import { withBootedApp } from "@kwivajs/testing/boot";
import { fileURLToPath } from "node:url";

const APP_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

/**
 * Boot the real application for a CLI command: config, kernel, services,
 * database migrations, auth, MCP and the queue are available inside `fn`
 * (all declared in `src/bootstrap/app.ts`), and every resource is disposed
 * afterwards. App commands are separate processes, so this is how they reach
 * the same service graph the HTTP server uses.
 */
export function withApp<T>(
  fn: (app: BootedRoot) => Promise<T> | T
): Promise<T> {
  return withBootedApp(fn, { root: APP_ROOT });
}
