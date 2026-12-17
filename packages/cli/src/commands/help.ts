// `list`, `help`, and `version` — generated from the full command registry.

import {
  defineCommand,
  KwivaError,
  type CommandDefinition,
  type CommandIO,
} from "@kwivajs/core";

import { commandName, formatCommandHelp, formatCommandList } from "../command";
import type { Output } from "../io/output";
import { createStyle, type Style } from "../io/style";
import { visibleCommands } from "../application/resolve";
import { printVersion } from "../application/version";
import { renderBanner } from "../io/banner";

async function commands(): Promise<ReadonlyArray<CommandDefinition>> {
  const { allCommands } = await import("../application/registry");
  return allCommands(process.cwd());
}

function styleOf(io: CommandIO): Style {
  return (io as Partial<Output>).style ?? createStyle(false);
}

function listAll(
  io: CommandIO,
  entries: ReadonlyArray<CommandDefinition>
): void {
  const style = styleOf(io);
  const formatted = formatCommandList(visibleCommands(entries), {
    style,
    group: true,
  });
  if ((io as Partial<Output>).banner === false) {
    io.line(formatted);
    return;
  }
  io.line(renderBanner(style));
  io.line(formatted);
}

export const helpCommands: ReadonlyArray<CommandDefinition> = [
  defineCommand({
    signature: "list {--json}",
    description: "List all available commands",
    handle: async (ctx) => {
      const entries = await commands();
      if (ctx.options["json"] === true) {
        ctx.io.json(
          visibleCommands(entries).map((command) => ({
            name: commandName(command),
            description: command.description ?? "",
            aliases: command.aliases ?? [],
          }))
        );
        return;
      }
      listAll(ctx.io, entries);
    },
  }),
  defineCommand({
    signature: "help {command?}",
    description: "Show help for a command",
    handle: async (ctx) => {
      const name = ctx.args["command"];
      if (typeof name === "string" && name.startsWith("make:")) {
        const { MAKE_KINDS, isMakeKind } = await import("../make/registry");
        if (name === "make:crud" || isMakeKind(name.slice(5))) {
          ctx.io.line(
            `Usage: kwiva ${name} <Name> [--force] [--dry-run] [--test]`
          );
          ctx.io.line(
            "Generators: " + MAKE_KINDS.map((kind) => `make:${kind}`).join(", ")
          );
          ctx.io.line("make:model also accepts -m, -f, -s, -c, -p and --all.");
          return;
        }
      }
      const entries = await commands();
      if (typeof name !== "string") {
        listAll(ctx.io, entries);
        return;
      }
      const found = entries.find(
        (command) =>
          commandName(command) === name ||
          (command.aliases ?? []).includes(name)
      );
      if (found === undefined) {
        throw new KwivaError("NOT_FOUND", `unknown command "${name}"`);
      }
      ctx.io.line(
        formatCommandHelp(found, "kwiva", { style: styleOf(ctx.io) })
      );
    },
  }),
  defineCommand({
    signature: "version",
    description: "Show Kwiva Framework version information",
    handle: async (ctx) => {
      printVersion(ctx.io, ctx.options["json"] === true);
    },
  }),
];
