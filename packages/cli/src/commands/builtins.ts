// Built-in commands as first-class `CommandDefinition`s (ADR-0133 D3).

import { defineCommand, type CommandDefinition } from "@kwiva/core";

import {
  createCommand,
  keyGenerateCommand,
  migrateCommand,
  migrateDownCommand,
  migrateGenerateCommand,
  migrateStatusCommand,
  routeListCommand,
  seedCommand,
  taskCommand,
} from "./app";
import { buildCommand } from "./build";
import { devCommand } from "./dev";
import {
  doctorCommand,
  mcpCommand,
  mcpPrintConfigCommand,
  searchReindexCommand,
  storageClearCommand,
  storageSyncCommand,
} from "./platform";
import { testCommand } from "./test";
import { workflowsWorkCommand } from "./workflows";

const root = (): string => process.cwd();

/** Parse an optional non-negative integer CLI option. */
function numberOption(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new TypeError(`--${name} must be a non-negative integer`);
  }
  return parsed;
}

export const builtinCommands: ReadonlyArray<CommandDefinition> = [
  defineCommand({
    signature:
      "dev {--port=3000} {--host=} {--max-body=} {--idle-timeout=} {--reuse-port}",
    description: "Start the dev server with HMR",
    help: "Watches src/ and rebuilds the client bundle on change.",
    handle: async (ctx) => {
      const port = Number(ctx.options["port"] ?? 3000);
      if (!Number.isInteger(port) || port < 1) {
        throw new TypeError("dev: --port must be a positive integer");
      }
      const host = ctx.options["host"];
      const maxBody = numberOption(ctx.options["max-body"], "max-body");
      const idleTimeout = numberOption(
        ctx.options["idle-timeout"],
        "idle-timeout"
      );
      await devCommand(root(), {
        port,
        io: ctx.io,
        ...(typeof host === "string" && host !== "" ? { hostname: host } : {}),
        ...(maxBody === undefined ? {} : { maxRequestBodySize: maxBody }),
        ...(idleTimeout === undefined ? {} : { idleTimeout }),
        ...(ctx.options["reuse-port"] === true ? { reusePort: true } : {}),
      });
    },
  }),
  defineCommand({
    signature: "build {--out=} {--minify}",
    description: "Emit the production client bundle",
    handle: async (ctx) => {
      const out = ctx.options["out"];
      const minify = ctx.options["minify"] !== false;
      await buildCommand(root(), {
        ...(typeof out === "string" ? { outDir: out } : {}),
        minify,
        io: ctx.io,
      });
    },
  }),
  defineCommand({
    signature: "test {args?*}",
    description: "Run bun test in the app root",
    handle: async (ctx) => {
      const args = ctx.args["args"];
      await testCommand(root(), Array.isArray(args) ? args : []);
    },
  }),
  defineCommand({
    signature: "new {name}",
    aliases: ["create"],
    description: "Scaffold a new app",
    handle: async (ctx) =>
      createCommand(root(), String(ctx.args["name"]), ctx.io),
  }),
  defineCommand({
    signature: "migrate",
    description: "Apply all pending migrations",
    handle: async (ctx) => migrateCommand(root(), ctx.io),
  }),
  defineCommand({
    signature: "migrate:generate",
    description: "Generate a migration from model drift",
    handle: async (ctx) => migrateGenerateCommand(root(), ctx.io),
  }),
  defineCommand({
    signature: "migrate:status",
    description: "Show applied and pending migrations",
    handle: async (ctx) => migrateStatusCommand(root(), ctx.io),
  }),
  defineCommand({
    signature: "migrate:rollback",
    aliases: ["migrate:down"],
    description: "Roll back the last migration batch",
    handle: async (ctx) => migrateDownCommand(root(), ctx.io),
  }),
  defineCommand({
    signature: "db:seed {name?}",
    aliases: ["seed"],
    description: "Run seeders (all or one)",
    handle: async (ctx) => {
      const name = ctx.args["name"];
      await seedCommand(
        root(),
        typeof name === "string" ? name : undefined,
        ctx.io
      );
    },
  }),
  defineCommand({
    signature: "task {name}",
    description: "Run a task by its exported const name",
    handle: async (ctx) =>
      taskCommand(root(), String(ctx.args["name"]), ctx.io),
  }),
  defineCommand({
    signature: "route:list {--json} {--method=} {--path=} {--name=}",
    description: "List all routes",
    handle: async (ctx) =>
      routeListCommand(root(), ctx.io, {
        json: ctx.options["json"] === true,
        ...(typeof ctx.options["method"] === "string"
          ? { method: ctx.options["method"] }
          : {}),
        ...(typeof ctx.options["path"] === "string"
          ? { path: ctx.options["path"] }
          : {}),
        ...(typeof ctx.options["name"] === "string"
          ? { name: ctx.options["name"] }
          : {}),
      }),
  }),
  defineCommand({
    signature: "key:generate {--force}",
    description: "Write APP_KEY to .env",
    handle: async (ctx) =>
      keyGenerateCommand(root(), ctx.options["force"] === true, ctx.io),
  }),
  defineCommand({
    signature: "storage:sync {from} {to} {--prune} {--dry-run}",
    description: "Copy objects between storage disks",
    handle: async (ctx) => {
      const flags = [
        ...(ctx.options["prune"] === true ? ["--prune"] : []),
        ...(ctx.options["dry-run"] === true ? ["--dry-run"] : []),
      ];
      await storageSyncCommand(
        root(),
        String(ctx.args["from"]),
        String(ctx.args["to"]),
        flags,
        ctx.io
      );
    },
  }),
  defineCommand({
    signature: "storage:clear {disk?} {--force}",
    description: "Clear objects from a storage disk",
    handle: async (ctx) => {
      const disk = ctx.args["disk"];
      await storageClearCommand(
        root(),
        typeof disk === "string" ? disk : undefined,
        ctx.options["force"] === true ? ["--force"] : [],
        ctx.io
      );
    },
  }),
  defineCommand({
    signature: "search:reindex {model?}",
    description: "Rebuild a searchable model's index",
    handle: async (ctx) => {
      const model = ctx.args["model"];
      await searchReindexCommand(
        root(),
        typeof model === "string" ? model : undefined,
        ctx.io
      );
    },
  }),
  defineCommand({
    signature: "mcp",
    description: "Serve MCP tools over stdio",
    handle: async (ctx) => mcpCommand(root(), ctx.io),
  }),
  defineCommand({
    signature: "mcp:print-config",
    description: "Print an agent-side MCP client config",
    handle: async (ctx) => mcpPrintConfigCommand(root(), ctx.io),
  }),
  defineCommand({
    signature: "workflows:work {--concurrency=}",
    description: "Run discovered workflows against the Postgres backend",
    handle: async (ctx) => {
      const value = ctx.options["concurrency"];
      const concurrency = typeof value === "string" ? Number(value) : undefined;
      if (
        concurrency !== undefined &&
        (!Number.isInteger(concurrency) || concurrency < 1)
      ) {
        throw new TypeError("workflows:work: --concurrency must be positive");
      }
      await workflowsWorkCommand(root(), {
        io: ctx.io,
        ...(concurrency === undefined ? {} : { concurrency }),
      });
    },
  }),
  defineCommand({
    signature: "doctor {--json}",
    description: "Validate storage/search/mcp config",
    handle: async (ctx) =>
      doctorCommand(root(), ctx.io, ctx.options["json"] === true),
  }),
];
