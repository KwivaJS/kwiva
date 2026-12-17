// Boot runtimes — app-declared engines and lifecycle the shared boot seam
// starts once the kernel exists, and stops in reverse order at shutdown.
//
// Config sections hold values; `defineApp` declarations hold code references.
// This module is the one place that turns the two into running resources, so
// `kwiva dev`, `kwiva serve` and tests compose the app identically.

import {
  createAuthRuntime,
  validateAuthConfig,
  type AuthInstance,
} from "@kwivajs/auth";
import type {
  AppDefinition,
  ConfigDefinition,
  JobsDatabaseHandle,
  JobsRuntimeLike,
  Kernel,
} from "@kwivajs/core";
import type { DatabaseHandle } from "@kwivajs/data";
import { migrate, type Migration } from "@kwivajs/data";
import type { AppServer, Controller, Middleware } from "@kwivajs/http";
import { dispatch } from "@kwivajs/jobs";
import {
  mountMcpController,
  toolProviderFromTools,
  validateMcpConfig,
  type McpConfig,
} from "@kwivajs/mcp";
import {
  resetNotificationDeliveryContext,
  setNotificationDeliveryContext,
} from "@kwivajs/notifications";
import {
  initWorkflows,
  isWorkflowDefinition,
  registerWorkflows,
  resetWorkflows,
} from "@kwivajs/workflows";

/** Disposers for everything installed after the kernel (reverse at shutdown). */
export interface BootRuntimes {
  readonly disposers: Array<() => void | Promise<void>>;
  /** App-composed job runtime, when `jobs.runtime` was declared. */
  readonly jobsRuntime?: JobsRuntimeLike;
}

/** Inputs for the post-kernel runtime phase. */
export interface InstallAppRuntimesOptions {
  readonly app: AppDefinition;
  readonly kernel: Kernel;
  readonly server: AppServer;
  /** Pre-built Better Auth instance (tests); otherwise created from config. */
  readonly authInstance?: AuthInstance;
}

/** The database URL the app's config (or environment) selected. */
function databaseUrl(config: ConfigDefinition): string | undefined {
  const section = config["database"] as { url?: unknown } | undefined;
  const configured = typeof section?.url === "string" ? section.url : undefined;
  return configured ?? process.env["DATABASE_URL"];
}

/** Apply migrations, queue, workflows, auth and app event context. */
export async function installAppRuntimes(
  input: InstallAppRuntimesOptions
): Promise<BootRuntimes> {
  const disposers: Array<() => void | Promise<void>> = [];
  try {
    const jobsRuntime = await installRuntimes(input, disposers);
    return {
      disposers,
      ...(jobsRuntime === undefined ? {} : { jobsRuntime }),
    };
  } catch (error) {
    // A later runtime failing must not leak what was already started.
    for (const dispose of [...disposers].reverse()) {
      try {
        await dispose();
      } catch {
        // Keep the original boot failure.
      }
    }
    throw error;
  }
}

/** The runtime sequence; each install appends its own disposer. */
async function installRuntimes(
  input: InstallAppRuntimesOptions,
  disposers: Array<() => void | Promise<void>>
): Promise<JobsRuntimeLike | undefined> {
  const { app, kernel, server, authInstance } = input;
  const { config, registry, appCtx } = kernel;

  const migrations = app.database?.migrations;
  if (migrations !== undefined && migrations.length > 0) {
    await migrate(migrations as Migration[]);
  }

  const jobs =
    app.jobs !== undefined && !Array.isArray(app.jobs) ? app.jobs : undefined;
  const pglite = (appCtx.database as DatabaseHandle | undefined)?.pglite;
  const url = databaseUrl(config);
  const database: JobsDatabaseHandle = {
    ...(url === undefined ? {} : { connectionString: url }),
    ...(pglite === undefined ? {} : { pglite }),
  };
  let jobsRuntime: JobsRuntimeLike | undefined;
  if (jobs?.runtime !== undefined) {
    // The composed runtime owns the engine and every store.
    jobsRuntime = await jobs.runtime(database);
    disposers.push(() => jobsRuntime?.close());
  } else if (jobs?.install !== undefined) {
    const stop = await jobs.install(database);
    if (typeof stop === "function") disposers.push(stop);
  }

  const workflows = config["workflows"];
  if (workflows !== undefined) {
    const pglite = (appCtx.database as DatabaseHandle | undefined)?.pglite;
    await initWorkflows(workflows, pglite === undefined ? {} : { pglite });
    registerWorkflows(
      registry.workflows.map((entry) => entry.unit).filter(isWorkflowDefinition)
    );
    disposers.push(() => resetWorkflows());
  }

  const auth = config["auth"];
  if (auth !== undefined) {
    validateAuthConfig(auth);
    const policies = app.auth?.policies;
    const runtime = createAuthRuntime({
      config: auth,
      ...(policies === undefined ? {} : { policies: policies as never }),
      ...(authInstance === undefined ? {} : { instance: authInstance }),
    });
    runtime.install(appCtx, server);
    disposers.push(() => runtime.dispose());
  }

  const events =
    app.events !== undefined && !Array.isArray(app.events)
      ? app.events
      : undefined;
  const unbind = events?.context?.(appCtx);
  if (typeof unbind === "function") disposers.push(unbind);

  // Notifications deliver through the app's configured mail transport, the
  // booted database, the jobs dispatcher and a signed-webhook secret. Mail is
  // left to the channel's ambient transport resolution so boot never fails
  // when no transport is configured.
  const databaseHandle = (appCtx as { database?: DatabaseHandle }).database;
  const webhookSecret = notificationWebhookSecret(config);
  setNotificationDeliveryContext({
    ...(databaseHandle === undefined ? {} : { database: databaseHandle }),
    ...(webhookSecret === undefined ? {} : { webhookSecret }),
    jobs: dispatch,
  });
  disposers.push(resetNotificationDeliveryContext);

  return jobsRuntime;
}

/** `notifications.webhookSecret`, else the webhook env var. */
function notificationWebhookSecret(
  config: ConfigDefinition
): string | undefined {
  const section = config["notifications"];
  if (typeof section === "object" && section !== null) {
    const value = (section as Record<string, unknown>)["webhookSecret"];
    if (typeof value === "string") return value;
  }
  return process.env["NOTIFICATION_WEBHOOK_SECRET"];
}

/**
 * MCP controllers the app declared, mounted after the discovered ones.
 * Returns nothing when the `mcp` config section is absent or not streamable.
 */
export function mcpControllersFor(
  app: AppDefinition,
  config: ConfigDefinition
): Array<{ name: string; controller: Controller }> {
  const section = config["mcp"];
  if (section === undefined) return [];
  const mcpConfig = validateMcpConfig(section as McpConfig);
  if (!mcpConfig.enabled || mcpConfig.transport !== "streamable") return [];
  const declared = app.mcp;
  return [
    {
      name: "McpController",
      controller: mountMcpController(mcpConfig, {
        providers: [toolProviderFromTools((declared?.tools ?? []) as never)],
        ...(declared?.resolveScope === undefined
          ? {}
          : { resolveScope: declared.resolveScope as never }),
        ...(declared?.middleware === undefined
          ? {}
          : { middleware: declared.middleware as Middleware[] }),
      }),
    },
  ];
}
