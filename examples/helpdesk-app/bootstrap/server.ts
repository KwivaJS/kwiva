// Help-desk composition root. All orchestration goes through the shared
// `bootAppFromRoot` seam; only app-specific wiring lives here.
//
// `createHelpdeskServer()` does not listen (tests drive `server.handle`);
// `startHelpdeskServer()` binds a port for the dev entry.

import {
  createAuthRuntime,
  validateAuthConfig,
  type AuthRuntime,
  type BetterAuthInstance,
} from "@kwiva/auth";
import { currentAuth, currentTenant } from "@kwiva/core";
import { getPglite } from "@kwiva/data";
import { installPgBossQueue } from "@kwiva/jobs-pg-boss";
import { mountMcpController, toolProviderFromTools } from "@kwiva/mcp";
import { bootAppFromRoot } from "@kwiva/testing/boot";
import type { AppServer } from "@kwiva/http";
import type { AssetManifest } from "@kwiva/ui";
import { fileURLToPath } from "node:url";

import {
  bindTicketAppContext,
  unbindTicketAppContext,
} from "../src/app/events/context";
import { app } from "./app";
import {
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
} from "../src/app/auth";
import { policyRegistry } from "../src/app/policies";
import { helpdeskMcpTools } from "../src/app/mcp/tools";
import { migrations } from "../src/database/migrations";
import { migrate } from "@kwiva/data";

export const APP_ROOT = fileURLToPath(new URL("../", import.meta.url));

export interface HelpdeskServer {
  readonly server: AppServer;
  readonly runtime?: AuthRuntime;
  readonly dispose: () => Promise<void>;
}

/** Optional boot wiring; `assets` injects the built stylesheet/script links. */
export interface HelpdeskServerOptions {
  readonly assets?: AssetManifest;
  /** Pre-built BA instance (tests); otherwise created from config. */
  readonly authInstance?: BetterAuthInstance;
}

function pageMiddleware(pattern: string) {
  // Page modules stay isomorphic; auth middleware is attached at boot.
  if (pattern === "/login" || pattern === "/register") return [];
  return pattern === "/"
    ? [LoadSessionMiddleware]
    : [LoadSessionMiddleware, EnsureAuthenticatedMiddleware];
}

/**
 * pg-boss is the preferred queue. With PGLite (the hermetic default), its
 * native in-process adapter shares the app's embedded PostgreSQL; a real
 * Postgres URL opts into the standard connection path.
 */
function installQueue(): () => Promise<void> {
  const url = process.env["DATABASE_URL"];
  const pglite = getPglite();
  if (url === undefined && pglite === undefined) return () => Promise.resolve();
  return installPgBossQueue(
    url !== undefined ? { connectionString: url } : { pglite }
  );
}

/** Boot the app (registered, not listening). */
export async function createHelpdeskServer(
  options: HelpdeskServerOptions = {}
): Promise<HelpdeskServer> {
  const booted = await bootAppFromRoot({
    root: APP_ROOT,
    name: app.name ?? "helpdesk-app",
    mountModelRoutes: true,
    enforceAutoRestPermissions: true,
    openAPI: {
      title: "Help Desk API",
      version: "0.1.0",
      description:
        "Kwiva reference app: tickets, tenancy and the M11 platform.",
      scalar: { withDefaultFonts: false },
    },
    pageMiddleware,
    ...(options.assets !== undefined ? { assets: options.assets } : {}),
    extraControllers: [
      {
        name: "McpController",
        controller: mountMcpController(
          {
            enabled: true,
            route: "/mcp",
            auth: "session",
            requireTenant: true,
          },
          {
            providers: [toolProviderFromTools(helpdeskMcpTools)],
            resolveScope: () => ({
              user: currentAuth()?.user ?? null,
              tenantId: currentTenant()?.tenantId,
            }),
            middleware: [LoadSessionMiddleware, EnsureAuthenticatedMiddleware],
          }
        ),
      },
    ],
  });
  const authSection = booted.kernel.appCtx.config["auth"];
  let runtime: AuthRuntime | undefined;
  if (authSection !== undefined) {
    validateAuthConfig(authSection);
    runtime = createAuthRuntime({
      config: authSection,
      policies: policyRegistry,
      ...(options.authInstance !== undefined
        ? { instance: options.authInstance }
        : {}),
    });
    runtime.install(booted.kernel.appCtx, booted.server);
  }
  bindTicketAppContext(booted.kernel.appCtx);
  await migrate(migrations);
  // The app's embedded PGLite is now live; pg-boss shares that database.
  const uninstallQueue = installQueue();
  return {
    server: booted.server,
    ...(runtime !== undefined ? { runtime } : {}),
    async dispose(): Promise<void> {
      unbindTicketAppContext();
      await uninstallQueue();
      runtime?.dispose();
      await booted.shutdown();
    },
  };
}

/** Boot and listen (dev entry). */
export async function startHelpdeskServer(
  port = 3000
): Promise<HelpdeskServer> {
  const booted = await createHelpdeskServer();
  await booted.server.start(port);
  return booted;
}

if (import.meta.main) {
  const booted = await startHelpdeskServer(3000);
  console.debug("helpdesk-app listening on port", booted.server.port);
  const stop = () => {
    void booted.dispose().then(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
