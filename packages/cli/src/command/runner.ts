// Discovery + dispatch for app commands (`src/app/commands/`, ADR-0013).

import { discoverKind } from "@kwiva/core";

import type { CommandDefinition } from "./define-command";
import { formatCommandHelp, parseCommandArgs } from "./parse";

function isCommand(unit: unknown): unit is CommandDefinition {
  if (typeof unit !== "object" || unit === null) return false;
  const candidate = unit as { name?: unknown; handler?: unknown };
  return (
    typeof candidate.name === "string" &&
    typeof candidate.handler === "function"
  );
}

/** Every command declared under `src/app/commands/` (flat folder, ADR-0013). */
export async function loadAppCommands(
  root: string = process.cwd()
): Promise<CommandDefinition[]> {
  const units = await discoverKind(root, "commands");
  const commands: CommandDefinition[] = [];
  for (const registered of units) {
    const unit = registered.unit;
    if (!isCommand(unit)) continue;
    if (commands.some((command) => command.name === unit.name)) {
      throw new TypeError(
        `kwiva: duplicate command "${unit.name}" in ${registered.source}`
      );
    }
    commands.push(unit);
  }
  return commands;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Run `kwiva <name> [...args]`. Returns the exit code, or `undefined` when no
 * app command matches (the caller falls back to its built-in dispatch).
 */
export async function dispatchAppCommand(
  root: string,
  argv: ReadonlyArray<string>
): Promise<number | undefined> {
  const [name, ...rest] = argv;
  if (name === undefined) return undefined;
  const definition = (await loadAppCommands(root)).find(
    (command) => command.name === name
  );
  if (definition === undefined) return undefined;

  const parsed = parseCommandArgs(definition, rest);
  if (parsed.help) {
    process.stdout.write(`${formatCommandHelp(definition)}\n`);
    return 0;
  }
  if (parsed.errors.length > 0) {
    for (const error of parsed.errors) {
      process.stderr.write(`kwiva ${name}: ${error}\n`);
    }
    process.stderr.write(`\n${formatCommandHelp(definition)}\n`);
    return 1;
  }
  try {
    await definition.handler(parsed.values);
    return 0;
  } catch (error) {
    process.stderr.write(`kwiva ${name}: ${errorText(error)}\n`);
    return 1;
  }
}
