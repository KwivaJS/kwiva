// The single command registry: built-ins, operations, help and app commands.

import type { CommandDefinition } from "@kwivajs/core";

import { loadAppCommands } from "../command";
import { agentCommands } from "../commands/agent";
import { builtinCommands } from "../commands/builtins";
import { helpCommands } from "../commands/help";
import { opsCommands } from "../commands/ops";
import { makeCommands } from "../make/commands";

/** Every command available to the `kwiva` binary and to `callCommand`. */
export async function allCommands(
  root: string = process.cwd()
): Promise<CommandDefinition[]> {
  return [
    ...builtinCommands,
    ...agentCommands,
    ...opsCommands,
    ...helpCommands,
    ...makeCommands,
    ...(await loadAppCommands(root)),
  ];
}
