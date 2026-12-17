// Output surface for every CLI command (ADR-0134). Commands never touch the
// streams directly; this layer owns color, quiet, JSON and buffering.

import type { CommandIO, CommandProgress } from "@kwivajs/core";
import Table from "cli-table3";

import { createStyle, type Style } from "./style";

export interface OutputOptions {
  readonly color?: boolean;
  readonly quiet?: boolean;
  readonly json?: boolean;
  readonly buffer?: boolean;
  /** Show a framework banner on discovery output. Defaults to true. */
  readonly banner?: boolean;
  readonly stdout?: { write(value: string): boolean };
  readonly stderr?: { write(value: string): boolean };
}

export interface Output extends CommandIO {
  /** True when `--json` is active. */
  readonly jsonMode: boolean;
  /** Resolved ANSI style for CLI-owned formatters. */
  readonly style: Style;
  /** Whether discovery output may include the framework banner. */
  readonly banner: boolean;
  /** Buffered stdout text (empty when `buffer` is false). */
  text(): string;
  /** Machine-readable write, used by `--json` commands. */
  json(value: unknown): void;
  /** Error stream write that stays visible under `--quiet`. */
  errorLine(message: string): void;
  /** Write prose even in quiet mode; used for explicit version requests. */
  always(message?: string): void;
}

interface Sinks {
  readonly out: (message: string) => void;
  readonly err: (message: string) => void;
  readonly chunks: string[];
}

function makeSinks(options: OutputOptions): Sinks {
  const chunks: string[] = [];
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  return {
    chunks,
    out: (message) => {
      if (options.buffer === true) chunks.push(message);
      else stdout.write(`${message}\n`);
    },
    err: (message) => {
      if (options.buffer !== true) stderr.write(`${message}\n`);
    },
  };
}

function makeProgress(
  sinks: Sinks,
  style: Style,
  total: number,
  enabled: boolean
): CommandProgress {
  let done = 0;
  return {
    advance: (by = 1) => {
      done += by;
      if (!enabled) return;
      const width = 20;
      const filled = Math.min(
        width,
        Math.round((done / Math.max(1, total)) * width)
      );
      sinks.out(
        `${style.dim("[")}${"█".repeat(filled)}${"·".repeat(width - filled)}${style.dim("]")} ${done}`
      );
    },
    finish: () => {
      if (enabled) sinks.out(style.green("done"));
    },
  };
}

/** Create an output surface with the supplied presentation flags. */
export function createOutput(options: OutputOptions = {}): Output {
  const sinks = makeSinks(options);
  const color = options.json === true ? false : (options.color ?? false);
  const style = createStyle(color);
  // --json reserves stdout for machine-readable envelopes; --quiet suppresses
  // everything except errors. Buffered output is kept for programmatic calls.
  const enabled =
    options.json !== true && options.quiet !== true && options.buffer !== true;
  const out = (message: string): void => {
    if (enabled || options.buffer === true) sinks.out(message);
  };
  return {
    jsonMode: options.json === true,
    style,
    banner: options.banner !== false,
    text: () => sinks.chunks.join("\n"),
    json: (value) => sinks.out(JSON.stringify(value)),
    errorLine: (message) => sinks.err(style.red(message)),
    always: (message = "") => sinks.out(message),
    line: (message = "") => out(message),
    info: (message) => out(style.cyan(message)),
    success: (message) => out(style.green(message)),
    warn: (message) => out(style.yellow(message)),
    error: (message) => sinks.err(style.red(message)),
    note: (title, body) =>
      out(`${style.bold(title)}${body === undefined ? "" : `\n  ${body}`}`),
    table: (head, rows) => {
      if (options.json === true) {
        sinks.out(JSON.stringify({ head, rows }));
        return;
      }
      const table = new Table({ head: [...head] });
      for (const row of rows) table.push([...row]);
      out(table.toString());
    },
    task: (label, state = "done") => {
      const mark =
        state === "done"
          ? style.green("✔")
          : state === "fail"
            ? style.red("✖")
            : style.dim("•");
      out(`${mark} ${label}`);
    },
    twoColumnDetail: (left, right) => {
      out(`${style.dim(left.padEnd(24))}${right ?? ""}`);
    },
    progress: (total) =>
      makeProgress(sinks, style, total, enabled && total > 0),
  };
}
