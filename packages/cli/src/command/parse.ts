// Signature-based argument parsing and generated help (ADR-0133).

import type {
  CommandArgs,
  CommandDefinition,
  ParsedOptions,
} from "@kwiva/core";

import type { Style } from "../io/style";

import {
  parseSignature,
  type ArgumentSpec,
  type OptionSpec,
  type SignatureSpec,
} from "./signature";

export interface ParsedArgs {
  readonly args: CommandArgs;
  readonly options: ParsedOptions;
  readonly help: boolean;
  readonly errors: string[];
}

function findOption(spec: SignatureSpec, name: string): OptionSpec | undefined {
  return spec.options.find(
    (option) => option.name === name || option.shortcut === name
  );
}

function put(
  target: ParsedOptions,
  option: OptionSpec,
  value: string | boolean
): void {
  if (!option.array) {
    target[option.name] = value;
    return;
  }
  const previous = target[option.name];
  const list = Array.isArray(previous)
    ? [...previous]
    : previous === undefined
      ? []
      : [String(previous)];
  list.push(String(value));
  target[option.name] = list;
}

function consumeOption(
  target: ParsedOptions,
  option: OptionSpec,
  inline: string | undefined,
  index: number,
  argv: ReadonlyArray<string>,
  errors: string[]
): number {
  if (option.kind === "flag") {
    put(target, option, inline === undefined ? true : inline !== "false");
    return 0;
  }
  if (inline !== undefined) {
    put(target, option, inline);
    return 0;
  }
  const next = argv[index + 1];
  if (next === undefined || next.startsWith("-")) {
    errors.push(`option --${option.name} requires a value`);
    return 0;
  }
  put(target, option, next);
  return 1;
}

function applyPositionals(
  spec: SignatureSpec,
  positional: ReadonlyArray<string>,
  args: CommandArgs,
  errors: string[]
): void {
  let cursor = 0;
  for (const argument of spec.arguments) {
    if (argument.array) {
      const rest = positional.slice(cursor);
      cursor = positional.length;
      args[argument.name] = rest;
      continue;
    }
    const value = positional[cursor];
    cursor += 1;
    if (value === undefined) {
      if (argument.default !== undefined)
        args[argument.name] = argument.default;
      continue;
    }
    args[argument.name] = value;
  }
  for (const extra of positional.slice(cursor)) {
    errors.push(`unexpected argument ${JSON.stringify(extra)}`);
  }
}

function splitDefault(value: string): string | string[] {
  return value.includes(",") ? value.split(/\s*,\s*/) : value;
}

function applyDefaults(
  spec: SignatureSpec,
  args: CommandArgs,
  options: ParsedOptions,
  errors: string[]
): void {
  for (const argument of spec.arguments) {
    if (args[argument.name] !== undefined || argument.default === undefined) {
      continue;
    }
    args[argument.name] = splitDefault(argument.default);
  }
  for (const option of spec.options) {
    if (options[option.name] !== undefined || option.default === undefined) {
      continue;
    }
    options[option.name] =
      typeof option.default === "boolean"
        ? option.default
        : splitDefault(option.default);
  }
  for (const argument of spec.arguments) {
    const value = args[argument.name];
    const missing = Array.isArray(value)
      ? value.length === 0
      : value === undefined;
    if (argument.required && missing) {
      errors.push(`missing required argument ${argument.name}`);
    }
  }
}

/** Parse `kwiva <name> [...]` arguments after the command word. */
export function parseCommandArgs(
  definition: CommandDefinition,
  argv: ReadonlyArray<string>
): ParsedArgs {
  const spec = parseSignature(definition.signature);
  const args: CommandArgs = {};
  const options: ParsedOptions = {};
  const errors: string[] = [];
  const positional: string[] = [];
  let help = false;
  let literal = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (literal) {
      positional.push(arg);
      continue;
    }
    if (arg === "--") {
      literal = true;
      continue;
    }
    if (arg === "-h" || arg === "--help") {
      help = true;
      continue;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      const option = findOption(spec, name);
      if (option === undefined) {
        errors.push(`unknown option --${name}`);
        continue;
      }
      index += consumeOption(
        options,
        option,
        eq === -1 ? undefined : arg.slice(eq + 1),
        index,
        argv,
        errors
      );
      continue;
    }
    if (arg.startsWith("-") && arg.length > 1) {
      const shortcut = arg.slice(1, 2);
      const option = findOption(spec, shortcut);
      if (option === undefined) {
        errors.push(`unknown option -${shortcut}`);
        continue;
      }
      const tail = arg.slice(2);
      index += consumeOption(
        options,
        option,
        tail === "" ? undefined : tail,
        index,
        argv,
        errors
      );
      continue;
    }
    positional.push(arg);
  }
  applyPositionals(spec, positional, args, errors);
  if (!help) applyDefaults(spec, args, options, errors);
  return { args, options, help, errors };
}

interface HelpRow {
  readonly label: string;
  readonly detail: string;
}

function rows(entries: ReadonlyArray<HelpRow>): string[] {
  const width = entries.reduce(
    (max, entry) => Math.max(max, entry.label.length),
    0
  );
  return entries.map((entry) =>
    entry.detail.length === 0
      ? `  ${entry.label.padEnd(width)}`
      : `  ${entry.label.padEnd(width)}  ${entry.detail}`
  );
}

function optionLabel(option: OptionSpec): string {
  const name = option.kind === "flag" ? option.name : `${option.name} <value>`;
  return option.shortcut === undefined
    ? `--${name}`
    : `-${option.shortcut}, --${name}`;
}

function optionDetail(option: OptionSpec): string {
  const notes: string[] = [];
  if (option.description !== undefined) notes.push(option.description);
  if (option.default !== undefined)
    notes.push(`default: ${String(option.default)}`);
  return notes.join(" — ");
}

/** Optional presentation for generated command help. */
export interface CommandHelpOptions {
  readonly style?: Style;
}

/** Generated `--help` text for one command definition. */
export function formatCommandHelp(
  definition: CommandDefinition,
  binary = "kwiva",
  options: CommandHelpOptions = {}
): string {
  const spec = parseSignature(definition.signature);
  const style = options.style;
  const heading = (value: string): string => style?.bold(value) ?? value;
  const lines: string[] = [
    `${heading("Usage")}: ${binary} ${definition.signature}`,
  ];
  if (definition.description !== undefined)
    lines.push("", definition.description);
  if (definition.help !== undefined) lines.push("", definition.help);
  if (spec.arguments.length > 0) {
    lines.push(
      "",
      heading("Arguments") + ":",
      ...rows(
        spec.arguments.map((argument) => ({
          label: argument.array ? `${argument.name}...` : argument.name,
          detail: [
            argument.description ?? "",
            argument.required ? "required" : "optional",
          ]
            .filter((part) => part.length > 0)
            .join(" — "),
        }))
      )
    );
  }
  lines.push(
    "",
    heading("Options") + ":",
    ...rows([
      ...spec.options.map((option) => ({
        label: optionLabel(option),
        detail: optionDetail(option),
      })),
      { label: "-h, --help", detail: "Show this help" },
    ])
  );
  if ((definition.aliases?.length ?? 0) > 0) {
    lines.push("", `${heading("Aliases")}: ${definition.aliases?.join(", ")}`);
  }
  return lines.join("\n");
}

/** Optional grouping and color for `formatCommandList`. */
export interface CommandListOptions {
  readonly style?: Style;
  readonly group?: boolean;
}

const PROJECT_COMMANDS = new Set([
  "new",
  "create",
  "dev",
  "build",
  "test",
  "task",
]);
const DISCOVERY_COMMANDS = new Set(["list", "help"]);
const DATABASE_COMMANDS = new Set(["db:seed", "seed", "key:generate"]);
const CONFIG_COMMANDS = new Set(["about", "env", "doctor", "version"]);
const EVENT_COMMANDS = new Set(["event", "queue", "schedule"]);
const PLATFORM_COMMANDS = new Set(["storage", "search", "mcp"]);

function groupFor(command: CommandDefinition): string {
  const name = parseSignature(command.signature).name;
  if (PROJECT_COMMANDS.has(name)) return "Project";
  if (DISCOVERY_COMMANDS.has(name)) return "Discovery";
  if (name.startsWith("make:") || name.startsWith("stub:")) return "Generate";
  if (
    name.startsWith("migrate") ||
    name.startsWith("db:") ||
    DATABASE_COMMANDS.has(name)
  )
    return "Database";
  if (name.startsWith("route:")) return "Routes";
  if (CONFIG_COMMANDS.has(name) || name.startsWith("config:")) return "Config";
  if (name.startsWith("key:")) return "Database";
  const prefix = name.includes(":") ? name.slice(0, name.indexOf(":")) : name;
  if (EVENT_COMMANDS.has(prefix)) return "Events & jobs";
  if (PLATFORM_COMMANDS.has(prefix) || name.startsWith("mcp:"))
    return "Platform";
  return "Commands";
}

function commandRow(
  command: CommandDefinition,
  width: number,
  style: Style | undefined
): string {
  const name = parseSignature(command.signature).name;
  const renderedName = style?.cyan(name.padEnd(width)) ?? name.padEnd(width);
  const description = command.description ?? "";
  const aliases = command.aliases ?? [];
  const aliasText =
    aliases.length === 0 || style === undefined
      ? ""
      : `  ${style.dim(`alias${aliases.length === 1 ? "" : "es"}: ${aliases.join(", ")}`)}`;
  const detail = `${description}${aliasText}`.trimEnd();
  return detail.length === 0
    ? `  ${renderedName}`
    : `  ${renderedName}  ${detail}`;
}

/** Flat or namespace-grouped command listing; plain output remains the default. */
export function formatCommandList(
  commands: ReadonlyArray<CommandDefinition>,
  options: CommandListOptions = {}
): string {
  const style = options.style;
  if (options.group !== true) {
    const width = commands.reduce(
      (max, command) =>
        Math.max(max, parseSignature(command.signature).name.length),
      0
    );
    return commands
      .map((command) => commandRow(command, width, style))
      .join("\n");
  }

  const groups = new Map<string, CommandDefinition[]>();
  for (const command of commands) {
    const group = groupFor(command);
    const entries = groups.get(group) ?? [];
    entries.push(command);
    groups.set(group, entries);
  }
  const order = [
    "Project",
    "Discovery",
    "Generate",
    "Database",
    "Routes",
    "Config",
    "Events & jobs",
    "Platform",
    "Commands",
  ];
  return order
    .filter((group) => (groups.get(group)?.length ?? 0) > 0)
    .map((group) => {
      const entries = [...(groups.get(group) ?? [])].sort((a, b) => {
        const left = parseSignature(a.signature).name;
        const right = parseSignature(b.signature).name;
        return left < right ? -1 : left > right ? 1 : 0;
      });
      const width = entries.reduce(
        (max, command) =>
          Math.max(max, parseSignature(command.signature).name.length),
        0
      );
      const heading = style?.bold(group) ?? group;
      return `  ${heading}\n${entries.map((command) => commandRow(command, width, style)).join("\n")}`;
    })
    .join("\n\n");
}
