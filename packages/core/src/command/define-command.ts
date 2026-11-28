// defineCommand — app-facing CLI command factory (catalog §580, ADR-0009).
//
// The const name IS the identity; it must end with the `Command` suffix. The
// `kwiva` binary discovers definitions from `src/app/commands/` (ADR-0013) and
// dispatches by `options.name`; option parsing and help are generated from
// `options.options`.

/** How an option is parsed: `option` takes a value, `flag` is boolean. */
export type CommandOptionKind = "option" | "flag";

export interface CommandOption {
  /** Parsing kind (default: `flag` when `default` is boolean, else `option`). */
  readonly type?: CommandOptionKind;
  readonly description?: string;
  /** Value used when the argument is absent. */
  readonly default?: string | boolean;
  /** Reject the invocation when the argument is absent (and has no default). */
  readonly required?: boolean;
}

/** Parsed values keyed by option name (kebab-case as declared). */
export type CommandOptions = Record<string, string | boolean | undefined>;

export interface CommandDefinition {
  /** Invoked as `kwiva <name>`; must be unique across discovered commands. */
  readonly name: string;
  readonly description?: string;
  readonly options?: Readonly<Record<string, CommandOption>>;
  readonly handler: (options: CommandOptions) => void | Promise<void>;
}

/** Resolved kind for an option (explicit `type` wins over the default). */
export function optionKind(option: CommandOption): CommandOptionKind {
  if (option.type !== undefined) return option.type;
  return typeof option.default === "boolean" ? "flag" : "option";
}

function assertCommandName(name: string): void {
  if (name.length === 0) {
    throw new TypeError("defineCommand: name must be a non-empty string");
  }
  if (/\s/.test(name) || name.startsWith("-")) {
    throw new TypeError(
      `defineCommand: name "${name}" must not contain whitespace or start with "-"`
    );
  }
}

function assertOption(name: string, option: CommandOption): void {
  if (
    option.type !== undefined &&
    option.type !== "option" &&
    option.type !== "flag"
  ) {
    throw new TypeError(
      `defineCommand: option "${name}" has unknown type ${JSON.stringify(option.type)}`
    );
  }
  const kind = optionKind(option);
  const fallback = option.default;
  if (fallback === undefined) return;
  const valid =
    kind === "flag"
      ? typeof fallback === "boolean"
      : typeof fallback === "string";
  if (!valid) {
    throw new TypeError(
      `defineCommand: option "${name}" default must be a ${
        kind === "flag" ? "boolean" : "string"
      }`
    );
  }
}

/**
 * Define a CLI command. Discovered from `src/app/commands/` by const identity;
 * `name` is the word typed after `kwiva`.
 */
export function defineCommand(options: CommandDefinition): CommandDefinition {
  assertCommandName(options.name);
  if (typeof options.handler !== "function") {
    throw new TypeError("defineCommand: handler must be a function");
  }
  for (const [name, option] of Object.entries(options.options ?? {})) {
    assertOption(name, option);
  }
  return { ...options, options: options.options ?? {} };
}
