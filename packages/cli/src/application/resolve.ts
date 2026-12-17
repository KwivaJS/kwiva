// Command resolution: exact name, alias, then did-you-mean (ADR-0133).

import type { CommandDefinition } from "@kwivajs/core";

import { suggest } from "../io/error";
import { commandName } from "../command/runner";

export interface Resolution {
  readonly definition?: CommandDefinition;
  readonly suggested?: string;
  readonly hidden: boolean;
}

/** Resolve a typed command word against the full command set. */
export function resolveCommand(
  commands: ReadonlyArray<CommandDefinition>,
  name: string
): Resolution {
  const exact = commands.find((command) => commandName(command) === name);
  if (exact !== undefined) return { definition: exact, hidden: false };
  const alias = commands.find((command) =>
    (command.aliases ?? []).includes(name)
  );
  if (alias !== undefined) return { definition: alias, hidden: true };
  const names = commands.flatMap((command) => [
    commandName(command),
    ...(command.aliases ?? []),
  ]);
  return { suggested: suggest(name, names), hidden: false };
}

/** Commands visible in `list` output (hidden aliases are not separate entries). */
export function visibleCommands(
  commands: ReadonlyArray<CommandDefinition>
): CommandDefinition[] {
  return commands.filter((command) => command.hidden !== true);
}
