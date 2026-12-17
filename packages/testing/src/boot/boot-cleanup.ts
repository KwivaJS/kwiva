// Failed-boot cleanup for the shared boot seam.
//
// Kept out of `boot-app-root.ts` so that file stays inside its size budget.

import type { Kernel } from "@kwivajs/core";
import { closeDatabase } from "@kwivajs/data";
import type { AppServer } from "@kwivajs/http";

import { resetBootGlobals } from "./global-resets";

/**
 * Release anything a failed boot already started. Every step runs even when an
 * earlier one throws; failures are swallowed so the original error survives.
 */
export async function cleanupFailedBoot(
  server: AppServer | undefined,
  kernel: Kernel | undefined
): Promise<void> {
  if (server !== undefined) await server.shutdown().catch(() => undefined);
  if (kernel !== undefined) await kernel.dispose().catch(() => undefined);
  // A throw during config application can precede the kernel: reset any
  // process-global that was already installed, then release the database
  // (unconditionally: `configureDatabase` may have thrown halfway through).
  await resetBootGlobals().catch(() => undefined);
  await closeDatabase().catch(() => undefined);
}
