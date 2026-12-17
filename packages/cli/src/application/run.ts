// Central CLI entry point (ADR-0133 D3, ADR-0135).

import {
  KwivaError,
  type CommandDefinition,
  type CommandInput,
  type CommandParams,
} from "@kwivajs/core";

import {
  commandName,
  formatCommandList,
  runDefinition,
  type ParsedArgs,
} from "../command";
import { renderError } from "../io/error";
import { createOutput, type Output } from "../io/output";
import { useColor } from "../io/style";
import { visibleCommands } from "./resolve";

import {
  ArtisanStartingEvent,
  CommandFinishedEvent,
  CommandStartingEvent,
  emitLifecycle,
} from "./events";
import type { GlobalFlags } from "./flags";
import { parseGlobalFlags } from "./flags";
import { makeContext } from "./context";
import { allCommands } from "./registry";
import { resolveCommand } from "./resolve";
import { printVersion } from "./version";
import { renderBanner } from "../io/banner";

export { CLI_VERSION } from "./version";

export interface RunOptions {
  readonly root?: string;
  readonly output?: Output;
  readonly input?: CommandInput;
  readonly tty?: boolean;
  readonly nested?: boolean;
  /** Overrides parsed globals, used by nested/programmatic calls. */
  readonly flags?: Partial<GlobalFlags>;
}

export interface CallCommandOptions extends RunOptions {
  /** Buffer output for `onOutput` instead of writing to the live streams. */
  readonly buffer?: boolean;
  readonly onOutput?: (text: string) => void;
}

const GLOBAL_PARAM_KEYS = new Set([
  "--env",
  "--json",
  "--quiet",
  "--verbose",
  "--no-ansi",
  "--no-interaction",
  "--version",
]);

interface SplitParams {
  readonly local: CommandParams;
  readonly flags: Partial<GlobalFlags>;
}

function splitParams(params: CommandParams): SplitParams {
  const local: Record<string, CommandParams[string]> = {};
  const flags: Record<string, string | boolean> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!GLOBAL_PARAM_KEYS.has(key)) {
      local[key] = value;
      continue;
    }
    const name = key.slice(2);
    flags[
      name === "no-ansi"
        ? "noAnsi"
        : name === "no-interaction"
          ? "noInteraction"
          : name
    ] = typeof value === "string" ? value : value === true;
  }
  return { local, flags: flags as Partial<GlobalFlags> };
}

function paramsToArgv(params: CommandParams): string[] {
  const argv: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (key.startsWith("--")) {
      if (typeof value === "boolean") {
        if (value) argv.push(key);
      } else if (Array.isArray(value)) {
        for (const item of value) argv.push(`${key}=${String(item)}`);
      } else if (value !== undefined) {
        argv.push(`${key}=${String(value)}`);
      }
      continue;
    }
    if (Array.isArray(value)) argv.push(...value.map(String));
    else if (value !== undefined) argv.push(String(value));
  }
  return argv;
}

/** Run a command programmatically with buffered output (ADR-0135 D1). */
export async function callCommand(
  name: string,
  params: CommandParams = {},
  options: CallCommandOptions = {}
): Promise<number> {
  const split = splitParams(params);
  const flags = { ...split.flags, ...options.flags };
  const output =
    options.output === undefined
      ? createOutput({
          buffer: options.buffer !== false,
          color: false,
          json: flags.json === true,
          quiet: flags.quiet === true,
          banner: false,
        })
      : { ...options.output, banner: false };
  const code = await run([name, ...paramsToArgv(split.local)], {
    root: options.root,
    input: options.input,
    tty: options.tty,
    nested: true,
    flags,
    output,
  });
  if (options.buffer !== false) options.onOutput?.(output.text());
  return code;
}

async function showOverview(output: Output, root: string): Promise<void> {
  const commands = visibleCommands(await allCommands(root));
  if (output.jsonMode) output.json({ commands: commands.map(commandName) });
  else {
    if (output.banner) output.line(renderBanner(output.style));
    output.line(
      formatCommandList(commands, {
        style: output.style,
        group: true,
      })
    );
  }
}

interface Trap {
  readonly signal: number;
  readonly handler: () => void;
}

function clearTraps(traps: ReadonlyArray<Trap>): void {
  for (const trap of traps)
    process.off(trap.signal as unknown as NodeJS.Signals, trap.handler);
}

function contextFor(
  definition: CommandDefinition,
  parsed: ParsedArgs,
  options: RunOptions,
  flags: GlobalFlags,
  output: Output,
  root: string,
  traps: Trap[]
): ReturnType<typeof makeContext> {
  return makeContext({
    definition,
    parsed: flags.json
      ? { ...parsed, options: { ...parsed.options, json: true } }
      : parsed,
    flags,
    output,
    input: options.input,
    call: (called, params) =>
      callCommand(called, params, {
        root,
        input: options.input,
        flags: { ...flags },
        onOutput: (text) => {
          if (text.length > 0) output.line(text);
        },
      }),
    callSilently: (called, params) =>
      callCommand(called, params, {
        root,
        input: options.input,
        flags: { ...flags },
      }),
    onTrap: (signal, callback) => {
      const handler = (): void => callback(signal);
      process.on(signal as unknown as NodeJS.Signals, handler);
      traps.push({ signal, handler });
    },
  });
}

async function executeDefinition(
  definition: CommandDefinition,
  rest: ReadonlyArray<string>,
  options: RunOptions,
  flags: GlobalFlags,
  output: Output,
  root: string
): Promise<number> {
  const name = commandName(definition);
  const traps: Trap[] = [];
  const started = Date.now();
  try {
    const code = await runDefinition(
      definition,
      rest,
      (def, parsed) =>
        contextFor(def, parsed, options, flags, output, root, traps),
      output,
      (parsed) =>
        emitLifecycle(CommandStartingEvent, {
          name,
          args: parsed.args,
          options: parsed.options,
        })
    );
    await emitLifecycle(CommandFinishedEvent, {
      name,
      exitCode: code,
      durationMs: Date.now() - started,
    });
    return code;
  } finally {
    clearTraps(traps);
  }
}

function unknownCommand(
  command: string,
  suggested: string | undefined,
  flags: GlobalFlags,
  output: Output
): number {
  output.errorLine(
    renderError(new KwivaError("NOT_FOUND", `unknown command "${command}"`), {
      color: !output.jsonMode,
      ...(suggested === undefined ? {} : { suggestion: suggested }),
      hint: "Run `kwiva list` to see available commands.",
      verbose: flags.verbose,
    })
  );
  return 1;
}

async function dispatch(
  argv: ReadonlyArray<string>,
  options: RunOptions,
  flags: GlobalFlags,
  output: Output,
  root: string
): Promise<number> {
  const command = argv[0];
  if (command === undefined) {
    await showOverview(output, root);
    return 0;
  }
  const resolution = resolveCommand(await allCommands(root), command);
  if (resolution.definition === undefined) {
    return unknownCommand(command, resolution.suggested, flags, output);
  }
  return executeDefinition(
    resolution.definition,
    argv.slice(1),
    options,
    flags,
    output,
    root
  );
}

/** Parse argv and dispatch to a built-in, app command, or generator. */
export async function run(
  argv: ReadonlyArray<string>,
  options: RunOptions = {}
): Promise<number> {
  const root = options.root ?? process.cwd();
  const parsed = parseGlobalFlags(argv);
  const flags: GlobalFlags = { ...parsed.flags, ...options.flags };
  if (flags.env !== undefined) process.env["KWIVA_ENV"] = flags.env;
  const output =
    options.output ??
    createOutput({
      color: useColor({
        noAnsi: flags.noAnsi,
        json: flags.json,
        tty: options.tty,
      }),
      json: flags.json,
      quiet: flags.quiet,
    });
  if (flags.version) {
    printVersion(output, flags.json);
    return 0;
  }
  if (!options.nested) {
    await emitLifecycle(ArtisanStartingEvent, { argv: [...argv] });
  }
  const args =
    parsed.command === undefined ? [] : [parsed.command, ...parsed.rest];
  if (flags.help && parsed.command === undefined) {
    await showOverview(output, root);
    return 0;
  }
  return dispatch(args, options, flags, output, root);
}
