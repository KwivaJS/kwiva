// CLI lifecycle events (ADR-0135) published through the installed event bus.

import type { CommandArgs, ParsedOptions } from "@kwivajs/core";
import { defineEvent, emit } from "@kwivajs/events";
import type { KwivaEvent } from "@kwivajs/events";

import { renderError } from "../io/error";
import { createOutput } from "../io/output";

export const ArtisanStartingEvent = defineEvent<{
  argv: string[];
}>({ name: "cli.artisan.starting" });

export const CommandStartingEvent = defineEvent<{
  name: string;
  args: CommandArgs;
  options: ParsedOptions;
}>({ name: "cli.command.starting" });

export const CommandFinishedEvent = defineEvent<{
  name: string;
  exitCode: number;
  durationMs: number;
}>({ name: "cli.command.finished" });

/** Emit a lifecycle event; subscriber errors never affect the exit code. */
export async function emitLifecycle<T extends Record<string, unknown>>(
  event: KwivaEvent<T>,
  data: T
): Promise<void> {
  try {
    await emit(event, data);
  } catch (error) {
    // Observable commands must not fail because a listener threw, but the
    // subscriber failure is surfaced on stderr through the IO layer.
    createOutput({ color: false }).errorLine(
      renderError(error, {
        color: false,
        hint: "CLI lifecycle subscriber failed; command continues",
      })
    );
  }
}
