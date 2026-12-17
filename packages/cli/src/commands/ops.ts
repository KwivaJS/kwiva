// Additional Artisan-shaped commands built from existing package seams
// (ADR-0133 D3, ADR-0135). No new engine imports live here.

import {
  discoverAppKind,
  KwivaError,
  defineCommand,
  type CommandDefinition,
} from "@kwivajs/core";
import {
  bunExists,
  bunJoinPath,
  bunReadText,
  bunRemoveFile,
  bunWriteText,
} from "@kwivajs/core/bun-native";
import { eventList } from "@kwivajs/events";
import {
  clearFailed,
  failedJobs,
  nextRun,
  retryFailed,
  startScheduler,
  startWorker,
  type Task,
} from "@kwivajs/jobs";

import { listStubs, publishStubs } from "../make/stubs";
import {
  CLI_NAME,
  CLI_PACKAGE_NAME,
  CLI_VERSION,
  FRAMEWORK_NAME,
} from "../application/version";
import { loadAppConfig } from "../server/config-sections";
import {
  migrateCommand,
  migrateDownCommand,
  migrateStatusCommand,
} from "./app";

const root = (): string => process.cwd();
const cacheFile = (): string =>
  bunJoinPath(root(), ".kwiva", "config.gen.json");

async function config(): Promise<Record<string, unknown>> {
  return (await loadAppConfig(root())) as Record<string, unknown>;
}

function taskUnits(units: ReadonlyArray<{ unit: unknown }>): Task[] {
  return units.flatMap(({ unit }) =>
    typeof unit === "object" && unit !== null && "handler" in unit
      ? [unit as Task]
      : []
  );
}

async function queueWork(ctx: {
  readonly options: Record<string, unknown>;
  readonly trap: (
    signals: number | ReadonlyArray<number>,
    callback: (signal: number) => void
  ) => void;
}): Promise<void> {
  const queue = ctx.options["queue"];
  const concurrency = Number(ctx.options["concurrency"] ?? 4);
  const worker = startWorker({
    ...(typeof queue === "string" ? { queues: [queue] } : {}),
    concurrency:
      Number.isInteger(concurrency) && concurrency > 0 ? concurrency : 4,
  });
  if (ctx.options["stop-when-empty"] === true) worker.stopWhenEmpty();
  ctx.trap([2, 15], () => void worker.stop());
  await new Promise<void>((resolve) => setTimeout(resolve, 25));
}

export const opsCommands: ReadonlyArray<CommandDefinition> = [
  defineCommand({
    signature: "about {--json}",
    description: "Show Kwiva Framework, application, and runtime information",
    handle: async (ctx) => {
      const sections = Object.keys(await config());
      const application = root().split(/[\\/]/).pop() ?? "app";
      const environment =
        process.env["KWIVA_ENV"] ?? process.env["NODE_ENV"] ?? "development";
      const runtime =
        typeof Bun !== "undefined" ? Bun.version : process.version;
      const details = {
        name: FRAMEWORK_NAME,
        version: CLI_VERSION,
        package: CLI_PACKAGE_NAME,
        cli: CLI_NAME,
        cliVersion: CLI_VERSION,
        application,
        environment,
        runtime: `Bun ${runtime}`,
        platform: process.platform,
        arch: process.arch,
        root: root(),
        config: sections,
      };
      if (ctx.options["json"] === true) {
        ctx.io.json(details);
        return;
      }
      ctx.io.table(
        ["Key", "Value"],
        [
          ["Kwiva Framework", FRAMEWORK_NAME],
          ["Version", `v${CLI_VERSION}`],
          ["CLI", CLI_NAME],
          ["CLI package", `${CLI_PACKAGE_NAME}@${CLI_VERSION}`],
          ["Application", application],
          ["Environment", environment],
          ["Runtime", `Bun ${runtime}`],
          ["Platform", `${process.platform}/${process.arch}`],
          ["Root", root()],
          ["Config", sections.join(", ") || "(none)"],
        ]
      );
    },
  }),
  defineCommand({
    signature: "env {--json}",
    description: "Show environment variables with secrets masked",
    handle: async (ctx) => {
      const entries = Object.entries(process.env)
        .filter(([key]) => key.startsWith("KWIVA_") || key === "NODE_ENV")
        .map(([key, value]) => {
          const masked = /KEY|SECRET|TOKEN|PASSWORD/.test(key)
            ? "********"
            : (value ?? "");
          return [key, masked];
        });
      if (ctx.options["json"] === true)
        ctx.io.json({ env: Object.fromEntries(entries) });
      else ctx.io.table(["Name", "Value"], entries);
    },
  }),
  defineCommand({
    signature: "config:show {key?} {--json}",
    description: "Print a config section",
    handle: async (ctx) => {
      const sections = await config();
      const key = ctx.args["key"];
      const value = typeof key === "string" ? sections[key] : sections;
      if (value === undefined) {
        throw new KwivaError(
          "NOT_FOUND",
          `config section "${String(key)}" not found`
        );
      }
      if (ctx.options["json"] === true || typeof key !== "string") {
        ctx.io.json(value);
        return;
      }
      ctx.io.line(`[${key}]`);
      ctx.io.line(JSON.stringify(value, null, 2));
    },
  }),
  defineCommand({
    signature: "config:cache",
    description: "Write a snapshot of the merged config",
    handle: async (ctx) => {
      const sections = await config();
      const json = JSON.stringify(
        sections,
        (_key, value) => (typeof value === "function" ? undefined : value),
        2
      );
      await bunWriteText(cacheFile(), `${json}\n`);
      ctx.io.success(`config cached to .kwiva/config.gen.json`);
    },
  }),
  defineCommand({
    signature: "config:clear",
    description: "Remove the config cache snapshot",
    handle: async (ctx) => {
      if (!(await bunExists(cacheFile()))) {
        ctx.io.warn("no config cache to clear");
        return;
      }
      await bunRemoveFile(cacheFile());
      ctx.io.success("config cache cleared");
    },
  }),
  defineCommand({
    signature: "event:list {--json}",
    description: "List events on the installed bus",
    handle: async (ctx) => {
      const events = eventList().map((entry) => [
        entry.name,
        entry.event.listeners.join(", "),
      ]);
      if (ctx.options["json"] === true) ctx.io.json(events);
      else ctx.io.table(["Event", "Listeners"], events);
    },
  }),
  defineCommand({
    signature: "schedule:list {--json}",
    description: "List scheduled tasks and their next run",
    handle: async (ctx) => {
      const units = taskUnits(await discoverAppKind(root(), "tasks"));
      const rows = units
        .filter((task) => task.schedule !== undefined)
        .map((task) => [
          task.description ?? task.schedule ?? "",
          task.schedule ?? "",
          nextRun(task.schedule ?? "* * * * *").toISOString(),
        ]);
      if (ctx.options["json"] === true) ctx.io.json(rows);
      else ctx.io.table(["Task", "Expression", "Next run"], rows);
    },
  }),
  defineCommand({
    signature: "schedule:run",
    description: "Run one scheduler tick",
    handle: async (ctx) => {
      const units = taskUnits(await discoverAppKind(root(), "tasks"));
      const result = await startScheduler({ tasks: units }).tick();
      ctx.io.success(
        `dispatched ${String(result.dispatched.length)} task(s), skipped ${String(result.skipped.length)}`
      );
    },
  }),
  defineCommand({
    signature: "schedule:work {--tick-ms=60000}",
    description: "Run the scheduler in the foreground",
    handle: async (ctx) => {
      const units = taskUnits(await discoverAppKind(root(), "tasks"));
      const tickMs = Number(ctx.options["tick-ms"] ?? 60_000);
      const scheduler = startScheduler({
        tasks: units,
        ...(Number.isInteger(tickMs) && tickMs > 0 ? { tickMs } : {}),
      });
      await new Promise<void>((resolve) => {
        ctx.trap([2, 15], () => {
          scheduler.stop();
          resolve();
        });
      });
    },
  }),
  defineCommand({
    signature: "queue:work {--queue=} {--concurrency=4} {--stop-when-empty}",
    aliases: ["queue:listen"],
    description: "Run queue workers until interrupted",
    handle: async (ctx) => queueWork(ctx),
  }),
  defineCommand({
    signature: "queue:failed {--json}",
    description: "List failed jobs (current process registry)",
    handle: async (ctx) => {
      const rows = failedJobs().map((job) => [job.id, job.queue, job.error]);
      if (ctx.options["json"] === true) ctx.io.json(rows);
      else ctx.io.table(["Id", "Job", "Error"], rows);
    },
  }),
  defineCommand({
    signature: "queue:retry {id?} {--all}",
    description: "Retry a failed job by id",
    handle: async (ctx) => {
      const id = ctx.args["id"];
      if (ctx.options["all"] === true) {
        for (const job of failedJobs()) await retryFailed(job.id);
      } else if (typeof id === "string") {
        await retryFailed(id);
      } else {
        throw new KwivaError("BAD_REQUEST", "queue:retry needs <id> or --all");
      }
    },
  }),
  defineCommand({
    signature: "queue:clear",
    description: "Clear the failed-job registry",
    handle: async (ctx) => {
      clearFailed();
      ctx.io.success("failed job registry cleared");
    },
  }),
  defineCommand({
    signature: "db:migrate",
    aliases: ["db:migrate:run"],
    description: "Alias of migrate",
    handle: async (ctx) => migrateCommand(root(), ctx.io),
  }),
  defineCommand({
    signature: "db:status",
    description: "Alias of migrate:status",
    handle: async (ctx) => migrateStatusCommand(root(), ctx.io),
  }),
  defineCommand({
    signature: "db:rollback",
    description: "Alias of migrate:rollback",
    handle: async (ctx) => migrateDownCommand(root(), ctx.io),
  }),
  defineCommand({
    signature: "stub:publish {kind?} {--force} {--dry-run} {--check}",
    description: "Publish generator stubs into the app for customization",
    handle: async (ctx) => {
      const kind = ctx.args["kind"];
      const { isMakeKind } = await import("../make/registry");
      const only =
        typeof kind === "string" && isMakeKind(kind)
          ? (kind as Parameters<typeof publishStubs>[1])
          : undefined;
      const dryRun =
        ctx.options["dry-run"] === true || ctx.options["check"] === true;
      const written = await publishStubs(root(), only, {
        force: ctx.options["force"] === true,
        dryRun,
      });
      ctx.io.success(
        `${dryRun ? "would publish" : "published"} ${String(written.length)} stub(s)`
      );
    },
  }),
  defineCommand({
    signature: "stub:list {--json}",
    description: "List built-in and published generator stubs",
    handle: async (ctx) => {
      const stubs = await listStubs(root());
      if (ctx.options["json"] === true) ctx.io.json(stubs);
      else {
        ctx.io.table(
          ["Available", "Published"],
          stubs.available.map((kind) => [
            kind,
            stubs.installed.includes(kind) ? "yes" : "no",
          ])
        );
      }
    },
  }),
  defineCommand({
    signature: "config:cache:read",
    hidden: true,
    description: "Read the cached config snapshot",
    handle: async (ctx) => {
      if (!(await bunExists(cacheFile()))) {
        throw new KwivaError("NOT_FOUND", "no config cache");
      }
      ctx.io.line(await bunReadText(cacheFile()));
    },
  }),
];
