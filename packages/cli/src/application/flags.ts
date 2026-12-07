// Global flags consumed by the CLI application before/after command dispatch.

export interface GlobalFlags {
  readonly env?: string;
  readonly json: boolean;
  readonly quiet: boolean;
  readonly verbose: boolean;
  readonly noAnsi: boolean;
  readonly noInteraction: boolean;
  readonly version: boolean;
  readonly help: boolean;
}

export interface GlobalParse {
  readonly flags: GlobalFlags;
  readonly command?: string;
  readonly rest: ReadonlyArray<string>;
}

const DEFAULTS: GlobalFlags = {
  json: false,
  quiet: false,
  verbose: false,
  noAnsi: false,
  noInteraction: false,
  version: false,
  help: false,
};

// `--help` is intentionally NOT global after the command word: `kwiva migrate
// --help` must reach `runDefinition` for command help.
const GLOBAL_AFTER_COMMAND = new Set([
  "--json",
  "--quiet",
  "--verbose",
  "--no-ansi",
  "--no-interaction",
  "--version",
  "-V",
  "--env",
]);

type MutableFlags = {
  -readonly [K in keyof GlobalFlags]?: GlobalFlags[K];
};

function setFlag(
  flags: MutableFlags,
  name: string,
  value: string | boolean
): void {
  switch (name) {
    case "json":
      flags.json = value === true || value === "true";
      break;
    case "quiet":
      flags.quiet = value === true || value === "true";
      break;
    case "verbose":
      flags.verbose = value === true || value === "true";
      break;
    case "no-ansi":
      flags.noAnsi = value === true || value === "true";
      break;
    case "no-interaction":
      flags.noInteraction = value === true || value === "true";
      break;
    case "version":
      flags.version = value === true || value === "true";
      break;
    case "help":
      flags.help = value === true || value === "true";
      break;
    case "env":
      if (typeof value === "string") flags.env = value;
      break;
    default:
      break;
  }
}

function nameAndValue(arg: string): { name: string; value?: string } {
  if (arg === "-V") return { name: "version" };
  if (arg === "-h") return { name: "help" };
  const eq = arg.indexOf("=");
  if (eq === -1) return { name: arg.slice(2) };
  return { name: arg.slice(2, eq), value: arg.slice(eq + 1) };
}

function applyGlobal(
  arg: string,
  next: string | undefined,
  flags: MutableFlags
): number {
  const { name, value } = nameAndValue(arg);
  if (
    name === "env" &&
    value === undefined &&
    next !== undefined &&
    !next.startsWith("--")
  ) {
    flags.env = next;
    return 1;
  }
  setFlag(flags, name, value ?? true);
  return 0;
}

function parseLeading(
  argv: ReadonlyArray<string>,
  flags: MutableFlags
): number {
  let index = 0;
  for (; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (!arg.startsWith("--") && arg !== "-V" && arg !== "-h") break;
    const known =
      arg === "-h" ||
      arg === "--help" ||
      arg === "--version" ||
      arg === "--quiet" ||
      arg === "--verbose" ||
      arg === "--no-ansi" ||
      arg === "--no-interaction" ||
      arg === "--json" ||
      arg === "-V" ||
      arg === "--env" ||
      arg.startsWith("--env=");
    if (!known) break;
    index += applyGlobal(arg, argv[index + 1], flags);
  }
  return index;
}

function stripTrailingGlobals(
  rest: ReadonlyArray<string>,
  flags: MutableFlags
): string[] {
  const out: string[] = [];
  let literal = false;
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index] ?? "";
    if (literal) {
      out.push(arg);
      continue;
    }
    if (arg === "--") {
      literal = true;
      out.push(arg);
      continue;
    }
    const base = arg.includes("=") ? arg.slice(0, arg.indexOf("=")) : arg;
    if (GLOBAL_AFTER_COMMAND.has(base)) {
      const hasInlineValue = arg.includes("=");
      const consumed = applyGlobal(
        arg,
        hasInlineValue ? undefined : rest[index + 1],
        flags
      );
      index += consumed;
      continue;
    }
    out.push(arg);
  }
  return out;
}

/** Parse global flags before/after the command word. */
export function parseGlobalFlags(argv: ReadonlyArray<string>): GlobalParse {
  const flags: MutableFlags = { ...DEFAULTS };
  const index = parseLeading(argv, flags);
  const command = argv[index];
  const trailing = argv.slice(index + 1);
  const rest =
    command === undefined ? [] : stripTrailingGlobals(trailing, flags);
  return {
    flags: flags as GlobalFlags,
    command,
    rest,
  };
}
