// Commands — `kwiva dev` / `build` / `test` / `make:*` / app-command dispatch.
//
// `main` parses argv (`kwiva <command> [...]`), runs the built-ins, then falls
// back to commands discovered under `src/app/commands/` (defineCommand).

import {
  dispatchAppCommand,
  formatCommandList,
  loadAppCommands,
} from "../command";
import { runMake } from "../make";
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

export {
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
export { buildCommand } from "./build";
export type { BuildCommandOptions } from "./build";
export { devCommand } from "./dev";
export type { DevCommandOptions } from "./dev";
export { isClientOnlyChange, isIgnorableChange } from "./watch";
export { testCommand } from "./test";
export {
  doctorCommand,
  mcpCommand,
  mcpPrintConfigCommand,
  searchReindexCommand,
  storageClearCommand,
  storageSyncCommand,
} from "./platform";

const HELP = `kwiva — the Kwiva CLI

  kwiva dev [--port <n>]        start the dev server (default port 3000)
  kwiva build [--out <dir>]     emit the production client bundle
  kwiva test [-- <args>]        run bun test in the app root
  kwiva create <name>           scaffold a new app
  kwiva migrate                 apply migrations
  kwiva migrate:generate        generate a migration from model drift
  kwiva migrate:status          show applied and pending migrations
  kwiva migrate:down            roll back the last migration batch
  kwiva seed [name]             run seeders (all or one)
  kwiva task <name>             run a task by const name
  kwiva route:list              list all routes
  kwiva key:generate            write APP_KEY to .env
  kwiva make:<construct> <Name> scaffold an app construct
  kwiva storage:sync <from> <to> [--prune] [--dry-run]
  kwiva storage:clear [disk] [--force]
  kwiva search:reindex [model]  rebuild a searchable model's GIN index
  kwiva mcp                     serve MCP tools over stdio
  kwiva mcp:print-config        print an agent-side MCP client config
  kwiva doctor                  validate storage/search/mcp config
  kwiva help                    print this help
`;

async function printHelp(root: string): Promise<void> {
  const commands = await loadAppCommands(root);
  const suffix =
    commands.length === 0 ? "" : `\n${formatCommandList(commands)}`;
  console.log(`${HELP}${suffix}`);
}

async function runDev(rest: ReadonlyArray<string>): Promise<void> {
  let port = 3000;
  const flag = rest.indexOf("--port");
  if (flag !== -1) {
    const value = Number(rest[flag + 1]);
    if (!Number.isInteger(value) || value < 1) {
      console.error("kwiva dev: --port must be a positive integer");
      process.exit(1);
    }
    port = value;
  }
  await devCommand(process.cwd(), { port });
}

async function runBuild(rest: ReadonlyArray<string>): Promise<void> {
  let outDir: string | undefined;
  const flag = rest.indexOf("--out");
  if (flag !== -1) outDir = rest[flag + 1];
  await buildCommand(process.cwd(), outDir === undefined ? {} : { outDir });
}

async function runTest(rest: ReadonlyArray<string>): Promise<void> {
  const separator = rest.indexOf("--");
  await testCommand(
    process.cwd(),
    separator === -1 ? rest : rest.slice(separator + 1)
  );
}

/** M8 app + DB commands. Returns true when it handled `command`. */
async function runAppCommand(
  root: string,
  command: string,
  rest: ReadonlyArray<string>
): Promise<boolean> {
  if (command === "create") {
    const name = rest[0];
    if (name === undefined) throw new Error("kwiva create needs <name>");
    await createCommand(root, name);
  } else if (command === "migrate") {
    await migrateCommand(root);
  } else if (command === "migrate:status") {
    await migrateStatusCommand(root);
  } else if (command === "migrate:down") {
    await migrateDownCommand(root);
  } else if (command === "migrate:generate") {
    await migrateGenerateCommand(root);
  } else if (command === "seed") {
    await seedCommand(root, rest[0]);
  } else if (command === "task") {
    const name = rest[0];
    if (name === undefined) throw new Error("kwiva task needs <name>");
    await taskCommand(root, name);
  } else if (command === "route:list") {
    await routeListCommand(root);
  } else if (command === "key:generate") {
    await keyGenerateCommand(root);
  } else {
    return false;
  }
  return true;
}

/** Parse argv (`kwiva <command> [...]`) and run. */
export async function main(argv: ReadonlyArray<string>): Promise<void> {
  const [command, ...rest] = argv;
  const root = process.cwd();
  if (command === undefined || command === "help" || command === "--help") {
    await printHelp(root);
    return;
  }
  if (command === "dev") {
    await runDev(rest);
    return;
  }
  if (command === "build") {
    await runBuild(rest);
    return;
  }
  if (command === "test") {
    await runTest(rest);
    return;
  }
  if (await runAppCommand(root, command, rest)) return;
  if (command.startsWith("make:")) {
    await runMake(root, command, rest);
    return;
  }
  if (command === "storage:sync") {
    const [from, to] = rest;
    if (from === undefined || to === undefined) {
      throw new Error("kwiva storage:sync needs <from> <to> disk names");
    }
    await storageSyncCommand(root, from, to, rest.slice(2));
    return;
  }
  if (command === "storage:clear") {
    const force = rest.includes("--force");
    const name = rest.find((arg) => !arg.startsWith("--"));
    await storageClearCommand(root, name, force ? ["--force"] : []);
    return;
  }
  if (command === "search:reindex") {
    await searchReindexCommand(root, rest[0]);
    return;
  }
  if (command === "mcp") {
    await mcpCommand(root);
    return;
  }
  if (command === "mcp:print-config") {
    await mcpPrintConfigCommand(root);
    return;
  }
  if (command === "doctor") {
    await doctorCommand(root);
    return;
  }
  const exitCode = await dispatchAppCommand(root, argv);
  if (exitCode !== undefined) {
    if (exitCode !== 0) process.exit(exitCode);
    return;
  }
  console.error(`kwiva: unknown command ${JSON.stringify(command)}\n\n${HELP}`);
  process.exit(1);
}
