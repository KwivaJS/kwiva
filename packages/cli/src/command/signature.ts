// Artisan-style signature parsing (ADR-0133). The grammar mirrors Laravel's
// `Illuminate\Console\Parser`: `{arg}`, `{arg?}`, `{arg=default}`, `{arg*}`,
// `{--flag}`, `{--opt=default}`, `{--x|opt=}` and `: description`.

export interface ArgumentSpec {
  readonly name: string;
  readonly required: boolean;
  readonly array: boolean;
  readonly default?: string;
  readonly description?: string;
}

export interface OptionSpec {
  readonly name: string;
  readonly shortcut?: string;
  readonly kind: "flag" | "option";
  readonly array: boolean;
  readonly default?: string | boolean;
  readonly description?: string;
}

export interface SignatureSpec {
  readonly name: string;
  readonly arguments: ReadonlyArray<ArgumentSpec>;
  readonly options: ReadonlyArray<OptionSpec>;
}

interface Token {
  readonly body: string;
  readonly description?: string;
}

function splitDescription(token: string): Token {
  const match = /^(.*?)\s*:\s+(.*)$/.exec(token.trim());
  if (match === null) return { body: token.trim() };
  return { body: match[1]?.trim() ?? "", description: match[2]?.trim() };
}

/** `{--x=}` declares a valued option with no default, not `""`. */
function fallbackOf(raw: string | undefined): string | undefined {
  return raw === undefined || raw === "" || raw === "*" ? undefined : raw;
}

function parseArgument(token: string): ArgumentSpec {
  const { body, description } = splitDescription(token);
  const names = body.split(/\s*=\s*/);
  const head = names[0] ?? "";
  const rawFallback = names[1];
  const fallback = fallbackOf(rawFallback);
  const array = head.endsWith("*") || rawFallback === "*";
  const optional = /\?\*?$/.test(head) || rawFallback !== undefined;
  const name = head.replace(/[?*]+$/, "");
  if (name.length === 0)
    throw new TypeError(`signature: empty argument in {${token}}`);
  const spec: ArgumentSpec = {
    name,
    required: !optional,
    array,
    ...(fallback === undefined ? {} : { default: fallback }),
    ...(description === undefined ? {} : { description }),
  };
  return spec;
}

function parseOption(token: string): OptionSpec {
  const { body, description } = splitDescription(token);
  const parts = body.split(/\s*\|\s*/);
  const shortcut = parts.length > 1 ? parts[0] : undefined;
  const head = parts.length > 1 ? (parts[1] ?? "") : body;
  const names = head.split(/\s*=\s*/);
  const rawName = names[0] ?? "";
  const rawFallback = names[1];
  const fallback = fallbackOf(rawFallback);
  const name = rawName.replace(/\*$/, "");
  if (name.length === 0)
    throw new TypeError(`signature: empty option in {${token}}`);
  const kind: "flag" | "option" = head.includes("=") ? "option" : "flag";
  const spec: OptionSpec = {
    name,
    ...(shortcut === undefined ? {} : { shortcut }),
    kind,
    array: rawName.endsWith("*") || rawFallback === "*",
    ...(fallback === undefined
      ? {}
      : { default: kind === "flag" ? fallback !== "false" : fallback }),
    ...(description === undefined ? {} : { description }),
  };
  return spec;
}

/** Parse one signature into its name, arguments and options. */
export function parseSignature(signature: string): SignatureSpec {
  const name = signature.trim().split(/\s+/)[0] ?? "";
  if (name.length === 0 || name.startsWith("{")) {
    throw new TypeError(
      `signature: unable to determine command name from "${signature}"`
    );
  }
  const arguments_: ArgumentSpec[] = [];
  const options: OptionSpec[] = [];
  for (const match of signature.matchAll(/\{\s*([^}]*?)\s*\}/g)) {
    const token = match[1] ?? "";
    if (token.startsWith("--")) options.push(parseOption(token.slice(2)));
    else arguments_.push(parseArgument(token));
  }
  return { name, arguments: arguments_, options };
}
