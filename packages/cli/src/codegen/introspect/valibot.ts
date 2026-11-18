// Valibot schema shapes — duck-typed `type` switch.

import { UNKNOWN, introspect, isRecord, literalTs, unionOf } from "./standard";
import type { IntrospectedType } from "./types";

/** Valibot scalar `type` → TS expression (no recursion needed). */
const SCALARS: Record<string, string> = {
  string: "string",
  string_format: "string",
  number: "number",
  nan: "number",
  boolean: "boolean",
  bigint: "bigint",
  date: "Date",
  blob: "Blob",
  symbol: "symbol",
  undefined: "undefined",
  void: "undefined",
  null: "null",
  never: "never",
  unknown: "unknown",
  any: "unknown",
  map: "Map<unknown, unknown>",
  set: "Set<unknown>",
};

function hasTransformPipe(schema: Record<string, unknown>): boolean {
  const pipe = schema["pipe"];
  if (!Array.isArray(pipe)) return false;
  return pipe.some(
    (item) =>
      isRecord(item) &&
      (item["type"] === "transform" || item["type"] === "raw_transform")
  );
}

function introspectEnum(schema: Record<string, unknown>): IntrospectedType {
  return unionOf(
    Object.values((schema["enum"] ?? {}) as Record<string, unknown>).map(
      (value) => ({ ts: literalTs(value), pure: true })
    )
  );
}

function introspectPicklist(schema: Record<string, unknown>): IntrospectedType {
  const options = schema["options"];
  if (!Array.isArray(options)) return UNKNOWN;
  return unionOf(
    options.map((option) => ({
      ts: literalTs(isRecord(option) ? (option["value"] ?? option) : option),
      pure: true,
    }))
  );
}

function introspectOptional(
  type: string,
  schema: Record<string, unknown>,
  seen: WeakSet<object>,
  impure: boolean
): IntrospectedType {
  const inner = introspect(schema["wrapped"], seen);
  const suffix = type === "nullable" ? " | null" : " | null | undefined";
  return { ts: `${inner.ts}${suffix}`, pure: inner.pure && !impure };
}

/** Composite wrappers (array/tuple/record/union/intersect/object). */
function introspectCollection(
  type: string,
  schema: Record<string, unknown>,
  seen: WeakSet<object>,
  impure: boolean
): IntrospectedType | undefined {
  switch (type) {
    case "array": {
      const inner = introspect(schema["item"], seen);
      return { ts: `ReadonlyArray<${inner.ts}>`, pure: inner.pure && !impure };
    }
    case "tuple": {
      const items = schema["items"];
      if (!Array.isArray(items)) return UNKNOWN;
      const parts = items.map((item) => introspect(item, seen));
      return {
        ts: `[${parts.map((part) => part.ts).join(", ")}]`,
        pure: parts.every((part) => part.pure) && !impure,
      };
    }
    case "record": {
      const value = introspect(schema["value"], seen);
      return { ts: `Record<string, ${value.ts}>`, pure: value.pure && !impure };
    }
    case "union":
    case "variant": {
      const options = schema["options"];
      if (!Array.isArray(options)) return UNKNOWN;
      const combined = unionOf(
        options.map((option) => introspect(option, seen))
      );
      return { ts: combined.ts, pure: combined.pure && !impure };
    }
    case "intersect": {
      const options = schema["options"];
      if (!Array.isArray(options)) return UNKNOWN;
      const parts = options.map((option) => introspect(option, seen));
      return {
        ts: parts.map((part) => part.ts).join(" & "),
        pure: parts.every((part) => part.pure) && !impure,
      };
    }
    case "object":
      return introspectObject(schema, seen, impure);
    default:
      return undefined;
  }
}

function introspectObject(
  schema: Record<string, unknown>,
  seen: WeakSet<object>,
  impure: boolean
): IntrospectedType {
  const entries = schema["entries"];
  if (!isRecord(entries)) return UNKNOWN;
  const fields: string[] = [];
  let pure = !impure;
  for (const [key, entry] of Object.entries(entries)) {
    const field = introspectField(key, entry, seen);
    if (!field.pure) pure = false;
    fields.push(field.ts);
  }
  const rest = schema["rest"];
  if (rest !== undefined) {
    const restType = introspect(rest, seen);
    if (restType.ts !== "never") {
      fields.push(`[key: string]: ${restType.ts}`);
      if (!restType.pure) pure = false;
    }
  }
  return { ts: `{\n${fields.join("\n")}\n}`, pure };
}

export function introspectValibot(
  schema: Record<string, unknown>,
  seen: WeakSet<object>
): IntrospectedType {
  const type = schema["type"];
  if (typeof type !== "string") return UNKNOWN;
  const impure = hasTransformPipe(schema);
  const wrap = (ts: string, pure = true): IntrospectedType => ({
    ts,
    pure: pure && !impure,
  });

  const scalar = SCALARS[type];
  if (scalar !== undefined) return wrap(scalar);
  if (type === "literal") return wrap(literalTs(schema["literal"]));
  if (type === "enum") return introspectEnum(schema);
  if (type === "picklist") return introspectPicklist(schema);
  if (type === "optional" || type === "nullish" || type === "nullable") {
    return introspectOptional(type, schema, seen, impure);
  }
  if (
    type === "non_nullable" ||
    type === "non_nullish" ||
    type === "non_optional"
  ) {
    const inner = introspect(schema["wrapped"], seen);
    return { ts: inner.ts, pure: inner.pure && !impure };
  }
  if (type === "fallback") {
    // Props spread into the wrapper; `fallback` key marks input-optional.
    return wrap("unknown", true);
  }
  return introspectCollection(type, schema, seen, impure) ?? UNKNOWN;
}

/** One object field: optionality from optional-ish wrappers + fallback. */
export function introspectField(
  key: string,
  entry: unknown,
  seen: WeakSet<object>
): IntrospectedType & { ts: string } {
  const safeKey = JSON.stringify(key);
  if (!isRecord(entry))
    return { ts: `readonly ${safeKey}: unknown;`, pure: true };
  const entryType = entry["type"];
  const hasDefault =
    (entryType === "optional" || entryType === "nullish") &&
    (entry as { default?: unknown }).default !== undefined;
  const isFallback = "fallback" in entry;
  if (entryType === "optional" || entryType === "nullish") {
    const inner = introspect((entry as { wrapped?: unknown }).wrapped, seen);
    if (hasDefault || isFallback) {
      // Present on output (default applies); optional on input.
      return { ts: `readonly ${safeKey}?: ${inner.ts};`, pure: inner.pure };
    }
    return { ts: `readonly ${safeKey}?: ${inner.ts};`, pure: inner.pure };
  }
  if (isFallback) {
    // Fallback spreads the inner schema's props: introspect the node as its
    // own type (input-optional via the key, required on output — the
    // callers decide key optionality; see emitInput/emitOutput).
    const inner = introspect(entry, seen);
    return { ts: `readonly ${safeKey}?: ${inner.ts};`, pure: inner.pure };
  }
  const inner = introspect(entry, seen);
  return { ts: `readonly ${safeKey}: ${inner.ts};`, pure: inner.pure };
}
