// Argument parsing + generated help for `defineCommand` (catalog §580).

import {
  optionKind,
  type CommandDefinition,
  type CommandOption,
  type CommandOptions,
} from "./define-command";

export interface ParsedArgs {
  values: CommandOptions;
  /** `-h` / `--help` was present. */
  help: boolean;
  /** Human-readable problems; empty means the invocation is valid. */
  errors: string[];
}

/** Split `--name=value` into its parts (`value` undefined without `=`). */
function splitFlag(arg: string): { name: string; value?: string } {
  const body = arg.slice(2);
  const eq = body.indexOf("=");
  if (eq === -1) return { name: body };
  return { name: body.slice(0, eq), value: body.slice(eq + 1) };
}

/** Consume one flag; returns how many argv entries were used (0, 1 or 2). */
function consumeFlag(
  arg: string,
  argv: ReadonlyArray<string>,
  index: number,
  specs: Readonly<Record<string, CommandOption>>,
  values: CommandOptions,
  errors: string[]
): number {
  const { name, value: inline } = splitFlag(arg);
  const spec = specs[name];
  if (spec === undefined) {
    errors.push(`unknown option --${name}`);
    return 0;
  }
  if (optionKind(spec) === "flag") {
    values[name] = inline === undefined ? true : inline !== "false";
    return 0;
  }
  if (inline !== undefined) {
    values[name] = inline;
    return 0;
  }
  const next = argv[index + 1];
  if (next === undefined || next.startsWith("--")) {
    errors.push(`option --${name} requires a value`);
    return 0;
  }
  values[name] = next;
  return 1;
}

/** Apply defaults and report missing required options. */
function applyDefaults(
  specs: Readonly<Record<string, CommandOption>>,
  values: CommandOptions,
  errors: string[]
): void {
  for (const [name, spec] of Object.entries(specs)) {
    if (values[name] !== undefined) continue;
    if (spec.default !== undefined) {
      values[name] = spec.default;
      continue;
    }
    if (spec.required === true) {
      errors.push(`missing required option --${name}`);
    }
  }
}

/** Parse `kwiva <name> [...args]` (args after the command word). */
export function parseCommandArgs(
  definition: CommandDefinition,
  argv: ReadonlyArray<string>
): ParsedArgs {
  const specs = definition.options ?? {};
  const values: CommandOptions = {};
  const errors: string[] = [];
  let help = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (arg === "-h" || arg === "--help") {
      help = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      errors.push(`unexpected argument ${JSON.stringify(arg)}`);
      continue;
    }
    index += consumeFlag(arg, argv, index, specs, values, errors);
  }
  if (!help) applyDefaults(specs, values, errors);
  return { values, help, errors };
}

interface OptionLine {
  label: string;
  description: string;
}

/** One help row per declared option (`--name <value>` / `--name`). */
function optionLines(
  specs: Readonly<Record<string, CommandOption>>
): OptionLine[] {
  return Object.entries(specs).map(([name, spec]) => {
    const label =
      optionKind(spec) === "flag" ? `--${name}` : `--${name} <value>`;
    const notes: string[] = [];
    if (spec.description !== undefined) notes.push(spec.description);
    if (spec.default !== undefined)
      notes.push(`default: ${String(spec.default)}`);
    if (spec.required === true && spec.default === undefined)
      notes.push("required");
    return { label, description: notes.join(" — ") };
  });
}

/** Generated `--help` text for one command. */
export function formatCommandHelp(
  definition: CommandDefinition,
  binary = "kwiva"
): string {
  const lines: string[] = [`Usage: ${binary} ${definition.name} [options]`];
  if (definition.description !== undefined) {
    lines.push("", definition.description);
  }
  const rows = [
    ...optionLines(definition.options ?? {}),
    { label: "-h, --help", description: "Show this help" },
  ];
  lines.push("", "Options:");
  const width = rows.reduce((max, row) => Math.max(max, row.label.length), 0);
  for (const row of rows) {
    const label = row.label.padEnd(width);
    lines.push(
      row.description.length === 0
        ? `  ${label}`
        : `  ${label}  ${row.description}`
    );
  }
  return lines.join("\n");
}

/** Listing appended to `kwiva help` for discovered app commands. */
export function formatCommandList(
  commands: ReadonlyArray<CommandDefinition>
): string {
  const lines = ["", "App commands:"];
  for (const command of commands) {
    const name = command.name.padEnd(
      commands.reduce((max, c) => Math.max(max, c.name.length), 0)
    );
    const description = command.description ?? "";
    lines.push(
      description.length === 0 ? `  ${name}` : `  ${name}  ${description}`
    );
  }
  return lines.join("\n");
}
