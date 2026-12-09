// Color policy for CLI output (ADR-0134). yoctocolors handles ANSI codes;
// this module only decides whether they are used.

import { bold, cyan, dim, green, red, yellow } from "yoctocolors";

export interface Style {
  readonly bold: (value: string) => string;
  readonly cyan: (value: string) => string;
  readonly dim: (value: string) => string;
  readonly green: (value: string) => string;
  readonly red: (value: string) => string;
  readonly yellow: (value: string) => string;
}

const identity = (value: string): string => value;

const PLAIN: Style = {
  bold: identity,
  cyan: identity,
  dim: identity,
  green: identity,
  red: identity,
  yellow: identity,
};

const COLOR: Style = { bold, cyan, dim, green, red, yellow };

/** Resolve color output from flags and the environment. */
export function useColor(options: {
  readonly color?: boolean;
  readonly noAnsi?: boolean;
  readonly json?: boolean;
  readonly tty?: boolean;
}): boolean {
  if (options.color !== undefined) return options.color;
  if (options.noAnsi === true || options.json === true) return false;
  if (process.env["NO_COLOR"] !== undefined) return false;
  if (process.env["TERM"] === "dumb") return false;
  const force = process.env["FORCE_COLOR"];
  if (force !== undefined && force !== "0" && force !== "false" && force !== "")
    return true;
  return options.tty ?? Boolean(process.stdout.isTTY);
}

export function createStyle(enabled: boolean): Style {
  return enabled ? COLOR : PLAIN;
}
