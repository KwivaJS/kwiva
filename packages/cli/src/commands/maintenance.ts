// Maintenance commands (W4-06, ADR-0145): `kwiva down`, `kwiva up` and
// `kwiva maintenance:status`.
//
// The flag is written through the same store resolution the HTTP middleware
// uses (`resolveMaintenanceStore`), so a CLI toggle and a running server agree:
// a shared cache/KV when configured, the flag file otherwise.

import { defineCommand, type CommandDefinition } from "@kwivajs/core";

import {
  clearMaintenance,
  maintenanceFilePath,
  readMaintenance,
  resolveMaintenanceStore,
  writeMaintenance,
  type MaintenanceState,
  type MaintenanceStore,
} from "@kwivajs/http";

import { loadAppConfig } from "../server/config-sections";

const root = (): string => process.cwd();

/** The store shared with `maintenance()` for this app root. */
export async function maintenanceStore(
  appRoot: string
): Promise<MaintenanceStore> {
  const config = await loadAppConfig(appRoot);
  return resolveMaintenanceStore(config, {
    filePath: maintenanceFilePath(appRoot),
  });
}

function retryOf(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new TypeError("--retry must be a non-negative integer (seconds)");
  }
  return parsed;
}

function allowOf(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  const list = (Array.isArray(value) ? value : [value])
    .map(String)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  return list.length === 0 ? undefined : list;
}

async function enable(appRoot: string, state: MaintenanceState): Promise<void> {
  await writeMaintenance(await maintenanceStore(appRoot), state);
}

export const maintenanceCommands: ReadonlyArray<CommandDefinition> = [
  defineCommand({
    signature: "down {--message=} {--retry=} {--allow=*}",
    description: "Put the application into maintenance mode",
    handle: async (ctx) => {
      const retry = retryOf(ctx.options["retry"]);
      const allow = allowOf(ctx.options["allow"]);
      const message = ctx.options["message"];
      await enable(root(), {
        enabled: true,
        ...(typeof message === "string" && message !== "" ? { message } : {}),
        ...(retry === undefined ? {} : { retryAfter: retry }),
        ...(allow === undefined ? {} : { allow }),
        updatedAt: Date.now(),
      });
      ctx.io.success("maintenance mode enabled");
    },
  }),
  defineCommand({
    signature: "up",
    description: "Leave maintenance mode",
    handle: async (ctx) => {
      await clearMaintenance(await maintenanceStore(root()));
      ctx.io.success("maintenance mode disabled");
    },
  }),
  defineCommand({
    signature: "maintenance:status {--json}",
    description: "Show the maintenance flag",
    handle: async (ctx) => {
      const state = await readMaintenance(await maintenanceStore(root()));
      if (ctx.options["json"] === true) {
        ctx.io.json(state ?? { enabled: false });
        return;
      }
      if (state === undefined || state.enabled !== true) {
        ctx.io.line("maintenance: off");
        return;
      }
      ctx.io.line("maintenance: on");
      if (state.message !== undefined) ctx.io.line(`message: ${state.message}`);
      if (state.retryAfter !== undefined)
        ctx.io.line(`retry-after: ${String(state.retryAfter)}s`);
      if (state.allow !== undefined && state.allow.length > 0)
        ctx.io.line(`allow: ${state.allow.join(", ")}`);
    },
  }),
];
