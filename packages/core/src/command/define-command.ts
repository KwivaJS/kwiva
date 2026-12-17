// defineCommand — app-facing CLI command factory (catalog §580, ADR-0009).
//
// The command identity is the first token of its Artisan-style `signature`
// (ADR-0133). The const name ends with `Command` by convention; the `kwiva`
// binary discovers definitions from `src/app/commands/` (ADR-0013).

/** Value of a positional argument after signature parsing. */
export type CommandArgValue = string | string[] | undefined;

/** Value of a named option after signature parsing. */
export type ParsedOptionValue = string | boolean | string[] | undefined;

export interface CommandArgs {
  [name: string]: CommandArgValue;
}

export interface ParsedOptions {
  [name: string]: ParsedOptionValue;
}

/** Parameters accepted by the programmatic command bus (ADR-0135). */
export interface CommandParams {
  readonly [name: string]:
    string | boolean | number | ReadonlyArray<string> | undefined;
}

export interface CommandProgress {
  advance(by?: number): void;
  finish(): void;
}

/** Structural output surface implemented by `@kwivajs/cli` (no engine import). */
export interface CommandIO {
  line(message?: string): void;
  info(message: string): void;
  success(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  note(title: string, body?: string): void;
  json(value: unknown): void;
  table(
    head: ReadonlyArray<string>,
    rows: ReadonlyArray<ReadonlyArray<string>>
  ): void;
  task(label: string, state?: "done" | "fail" | "skip"): void;
  twoColumnDetail(left: string, right?: string): void;
  progress(total: number): CommandProgress;
}

/** Structural prompt surface implemented by `@kwivajs/cli`. */
export interface CommandInput {
  ask(question: string, options?: { default?: string }): Promise<string>;
  confirm(question: string, options?: { default?: boolean }): Promise<boolean>;
  select(
    question: string,
    choices: ReadonlyArray<string>,
    initial?: string
  ): Promise<string>;
  secret(question: string): Promise<string>;
}

export interface CommandContext {
  readonly name: string;
  readonly args: CommandArgs;
  readonly options: ParsedOptions;
  readonly io: CommandIO;
  readonly input: CommandInput;
  readonly call: (name: string, params?: CommandParams) => Promise<number>;
  readonly callSilently: (
    name: string,
    params?: CommandParams
  ) => Promise<number>;
  readonly trap: (
    signals: number | ReadonlyArray<number>,
    callback: (signal: number) => void
  ) => void;
}

export interface CommandDefinition {
  /** `name {arg} {--option}` — the single command contract (ADR-0133). */
  readonly signature: string;
  readonly description?: string;
  readonly help?: string;
  readonly aliases?: ReadonlyArray<string>;
  readonly hidden?: boolean;
  readonly handle: (context: CommandContext) => void | Promise<void>;
}

function assertSignature(signature: string): string {
  if (signature.length === 0) {
    throw new TypeError("defineCommand: signature must be a non-empty string");
  }
  const name = signature.split(/\s+/)[0] ?? "";
  if (name.length === 0 || name.startsWith("-")) {
    throw new TypeError(
      `defineCommand: signature "${signature}" must start with a command name`
    );
  }
  return name;
}

/**
 * Define a CLI command. Discovered from `src/app/commands/` by const identity;
 * the first signature token is the word typed after `kwiva`.
 */
export function defineCommand(
  definition: CommandDefinition
): CommandDefinition {
  assertSignature(definition.signature);
  if (typeof definition.handle !== "function") {
    throw new TypeError("defineCommand: handle must be a function");
  }
  for (const alias of definition.aliases ?? []) {
    if (alias.length === 0 || /\s/.test(alias)) {
      throw new TypeError(
        `defineCommand: invalid alias ${JSON.stringify(alias)}`
      );
    }
  }
  return {
    ...definition,
    aliases: definition.aliases === undefined ? [] : [...definition.aliases],
  };
}
