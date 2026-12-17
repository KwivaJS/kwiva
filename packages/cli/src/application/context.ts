// Build the handler context from parsed input and the active output policy.

import type {
  CommandContext,
  CommandDefinition,
  CommandInput,
  CommandParams,
  CommandIO,
} from "@kwivajs/core";

import type { ParsedArgs } from "../command/parse";
import { commandName } from "../command/runner";
import { createInput } from "../io/input";
import { createOutput, type Output } from "../io/output";

import type { GlobalFlags } from "./flags";

export interface ContextOptions {
  readonly definition: CommandDefinition;
  readonly parsed: ParsedArgs;
  readonly flags: GlobalFlags;
  readonly output?: Output;
  readonly input?: CommandInput;
  readonly call: (name: string, params?: CommandParams) => Promise<number>;
  readonly callSilently: (
    name: string,
    params?: CommandParams
  ) => Promise<number>;
  /** Registration hook so the runner can remove listeners after a run. */
  readonly onTrap?: (
    signal: number,
    callback: (signal: number) => void
  ) => void;
}

/** Assemble the structural `CommandContext` passed to every handler. */
export function makeContext(options: ContextOptions): CommandContext {
  const io: CommandIO =
    options.output ??
    createOutput({
      color: options.flags.json ? false : undefined,
      json: options.flags.json,
      quiet: options.flags.quiet,
    });
  const input =
    options.input ?? createInput({ interactive: !options.flags.noInteraction });
  return {
    name: commandName(options.definition),
    args: options.parsed.args,
    options: options.parsed.options,
    io,
    input,
    call: options.call,
    callSilently: options.callSilently,
    trap: (signals, callback) => {
      for (const signal of Array.isArray(signals) ? signals : [signals]) {
        const register =
          options.onTrap ??
          ((sig, handler) =>
            process.on(sig as unknown as NodeJS.Signals, handler));
        register(signal, () => callback(signal));
      }
    },
  };
}
