// Command listing (split from `parse.ts` to keep each file under the
// decomposition budget). Flat or namespace-grouped output; plain is default.

import type { Style } from "../io/style";
import type { CommandDefinition } from "./define-command";
import { parseSignature } from "./signature";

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
