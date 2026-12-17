// Discovery + dispatch for app commands (`src/app/commands/`, ADR-0013).

import {
  discoverAppKind,
  KwivaError,
  type CommandContext,
  type CommandDefinition,
} from "@kwivajs/core";

import { createInput } from "../io/input";
import { createOutput } from "../io/output";
import type { Style } from "../io/style";
import { formatCommandHelp, parseCommandArgs, type ParsedArgs } from "./parse";
import { parseSignature } from "./signature";

export type ContextFactory = (
  definition: CommandDefinition,
  parsed: ParsedArgs
) => CommandContext;

function isCommand(unit: unknown): unit is CommandDefinition {
  if (typeof unit !== "object" || unit === null) return false;
  const candidate = unit as { signature?: unknown; handle?: unknown };
  return (
    typeof candidate.signature === "string" &&
    typeof candidate.handle === "function"
  );
}

/** Command word from its signature. */
export function commandName(definition: CommandDefinition): string {
  return parseSignature(definition.signature).name;
}

/** Every command declared in the global tree and feature modules (ADR-0108). */
export async function loadAppCommands(
  root: string = process.cwd()
): Promise<CommandDefinition[]> {
  const units = await discoverAppKind(root, "commands");
  const commands: CommandDefinition[] = [];
  for (const registered of units) {
    const unit = registered.unit;
    if (!isCommand(unit)) continue;
    const name = commandName(unit);
    if (commands.some((command) => commandName(command) === name)) {
      throw new TypeError(
        `kwiva: duplicate command "${name}" in ${registered.source}${registered.module === undefined ? "" : ` (module "${registered.module.name}")`}`
      );
    }
    commands.push(unit);
  }
  return commands;
}

function fallbackContext(
  definition: CommandDefinition,
  parsed: ParsedArgs
): CommandContext {
  const unavailable = (): never => {
    throw new KwivaError(
      "BAD_REQUEST",
      "command calls require an application context"
    );
  };
  return {
    name: commandName(definition),
    args: parsed.args,
    options: parsed.options,
    io: createOutput({ color: false, quiet: true }),
    input: createInput({ interactive: false }),
    call: unavailable,
    callSilently: unavailable,
    trap: () => {},
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface Sink {
  line(message?: string): void;
  error(message: string): void;
  readonly style?: Style;
}

const DEFAULT_SINK: Sink = createOutput();

/** Run one parsed definition; returns its exit code. */
export async function runDefinition(
  definition: CommandDefinition,
  rest: ReadonlyArray<string>,
  makeContext: ContextFactory = fallbackContext,
  sink: Sink = DEFAULT_SINK,
  onParsed?: (parsed: ParsedArgs) => void | Promise<void>
): Promise<number> {
  const parsed = parseCommandArgs(definition, rest);
  await onParsed?.(parsed);
  if (parsed.help) {
    sink.line(
      formatCommandHelp(definition, "kwiva", {
        ...(sink.style === undefined ? {} : { style: sink.style }),
      })
    );
    return 0;
  }
  if (parsed.errors.length > 0) {
    for (const error of parsed.errors) {
      sink.error(`kwiva ${commandName(definition)}: ${error}`);
    }
    sink.line(
      `\n${formatCommandHelp(definition, "kwiva", {
        ...(sink.style === undefined ? {} : { style: sink.style }),
      })}`
    );
    return 1;
  }
  try {
    await definition.handle(makeContext(definition, parsed));
    return 0;
  } catch (error) {
    sink.error(`kwiva ${commandName(definition)}: ${errorText(error)}`);
    return 1;
  }
}

/**
 * Run `kwiva <name> [...args]`. Returns the exit code, or `undefined` when no
 * app command matches (the caller falls back to its built-in dispatch).
 */
export async function dispatchAppCommand(
  root: string,
  argv: ReadonlyArray<string>,
  makeContext?: ContextFactory
): Promise<number | undefined> {
  const [name, ...rest] = argv;
  if (name === undefined) return undefined;
  const commands = await loadAppCommands(root);
  const definition = commands.find(
    (command) =>
      commandName(command) === name || (command.aliases ?? []).includes(name)
  );
  if (definition === undefined) return undefined;
  return runDefinition(definition, rest, makeContext);
}
