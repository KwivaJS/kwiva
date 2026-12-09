// Framed CLI errors and did-you-mean suggestions (ADR-0133 D3, ADR-0134).

import leven from "leven";

import { createStyle } from "./style";

export interface ErrorFrameOptions {
  readonly color?: boolean;
  readonly hint?: string;
  readonly suggestion?: string;
  readonly verbose?: boolean;
}

/** Nearest candidate by edit distance, or undefined when none is close. */
export function suggest(
  input: string,
  candidates: ReadonlyArray<string>
): string | undefined {
  let best: string | undefined;
  let distance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const value = leven(input, candidate);
    if (value < distance) {
      distance = value;
      best = candidate;
    }
  }
  const tolerance = Math.max(1, Math.floor(input.length / 3));
  return distance <= tolerance ? best : undefined;
}

/** Render a framed error block to a string (no stream writes). */
export function renderError(
  error: unknown,
  options: ErrorFrameOptions = {}
): string {
  const style = createStyle(options.color ?? false);
  const message = error instanceof Error ? error.message : String(error);
  const lines = ["ERROR", `  ${message}`];
  if (options.suggestion !== undefined) {
    lines.push("", `  Did you mean ${options.suggestion}?`);
  }
  if (options.hint !== undefined) lines.push("", `  ${options.hint}`);
  if (options.verbose === true && error instanceof Error && error.stack) {
    lines.push("", ...error.stack.split("\n").map((line) => `  ${line}`));
  }
  const width = lines.reduce((max, line) => Math.max(max, line.length), 0) + 2;
  const top = style.red(`╭${"─".repeat(width)}╮`);
  const bottom = style.red(`╰${"─".repeat(width)}╯`);
  const body = lines.map((line, index) =>
    index === 0
      ? `│ ${style.red(style.bold(line.padEnd(width - 2)))} │`
      : `│ ${line.padEnd(width - 2)} │`
  );
  return [top, ...body, bottom].join("\n");
}
