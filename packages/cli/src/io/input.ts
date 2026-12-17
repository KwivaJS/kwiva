// Prompt surface backed by @clack/prompts (ADR-0134). Prompts degrade to
// defaults in non-interactive runs rather than hanging a CI job.

import { KwivaError, type CommandInput } from "@kwivajs/core";
import {
  confirm as clackConfirm,
  isCancel,
  password,
  select as clackSelect,
  spinner as clackSpinner,
  text,
} from "@clack/prompts";

export interface InputOptions {
  readonly interactive?: boolean;
}

function answer<T>(value: T | symbol): Exclude<T, symbol> {
  if (isCancel(value)) {
    throw new KwivaError("BAD_REQUEST", "prompt cancelled");
  }
  return value as Exclude<T, symbol>;
}

function requireInteractive(interactive: boolean, fallback?: string): string {
  if (fallback !== undefined && !interactive) return fallback;
  throw new KwivaError(
    "BAD_REQUEST",
    "a prompt requires an interactive terminal"
  );
}

/** Create the structural prompt surface used by `CommandContext`. */
export function createInput(options: InputOptions = {}): CommandInput {
  const interactive =
    options.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  return {
    ask: async (question, settings) => {
      if (!interactive && settings?.default !== undefined) {
        return settings.default;
      }
      requireInteractive(interactive);
      return answer(
        await text({
          message: question,
          ...(settings?.default === undefined
            ? {}
            : { defaultValue: settings.default }),
        })
      );
    },
    confirm: async (question, settings) => {
      if (!interactive) return settings?.default ?? false;
      return answer(
        await clackConfirm({
          message: question,
          ...(settings?.default === undefined
            ? {}
            : { initialValue: settings.default }),
        })
      );
    },
    select: async (question, choices, initial) => {
      if (!interactive && initial !== undefined) return initial;
      requireInteractive(interactive);
      return answer(
        await clackSelect({
          message: question,
          options: choices.map((value) => ({ value, label: value })),
          ...(initial === undefined ? {} : { initialValue: initial }),
        })
      );
    },
    secret: async (question) => {
      requireInteractive(interactive);
      return answer(await password({ message: question }));
    },
  };
}

/** Spinner factory for long-running commands (quiet runs get no animation). */
export function createSpinner(enabled: boolean): () => {
  start(message?: string): void;
  stop(message?: string, code?: number): void;
  message(message?: string): void;
} {
  if (!enabled) {
    return () => ({ start: () => {}, stop: () => {}, message: () => {} });
  }
  return () => clackSpinner();
}
