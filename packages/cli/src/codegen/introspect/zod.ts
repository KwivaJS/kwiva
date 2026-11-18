// Zod schema shapes (v3 `_def`, v4 `_zod` — duck-typed, best-effort).

import { UNKNOWN, introspect, isRecord, literalTs, unionOf } from "./standard";
import type { IntrospectedType } from "./types";

/** Zod scalar `type` → TS expression (no recursion needed). */
const SCALARS: Record<string, string> = {
  string: "string",
  number: "number",
  nan: "number",
  boolean: "boolean",
  bigint: "bigint",
  date: "Date",
  undefined: "undefined",
  void: "undefined",
  null: "null",
  never: "never",
  unknown: "unknown",
  any: "unknown",
};

function zodDef(
  schema: Record<string, unknown>
): Record<string, unknown> | undefined {
  const v4 = schema["_zod"];
  if (isRecord(v4) && isRecord(v4["def"])) {
    return { ...v4["def"], __v4: true } as Record<string, unknown>;
  }
  const def = schema["_def"];
  return isRecord(def) ? def : undefined;
}

function zodShape(
  def: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (def["__v4"] === true) {
    return isRecord(def["shape"])
      ? (def["shape"] as Record<string, unknown>)
      : undefined;
  }
  const shape = (def["shape"] ?? def["_def"]) as unknown;
  if (typeof shape === "function") {
    const resolved = (shape as () => unknown)();
    return isRecord(resolved) ? resolved : undefined;
  }
  return isRecord(shape) ? shape : undefined;
}

/** Normalize `ZodString`/`string`/`typeName` to a lowercase kind. */
function zodNorm(def: Record<string, unknown>): string {
  const rawType = def["type"] ?? def["typeName"];
  return typeof rawType === "string"
    ? rawType.replace(/^Zod/, "").replace(/^([a-z])/, (c) => c.toLowerCase())
    : "";
}

function introspectZodEnum(def: Record<string, unknown>): IntrospectedType {
  const values = def["values"] ?? def["entries"];
  if (Array.isArray(values)) {
    return unionOf(values.map((v) => ({ ts: literalTs(v), pure: true })));
  }
  if (isRecord(values)) {
    return unionOf(
      Object.values(values).map((v) => ({ ts: literalTs(v), pure: true }))
    );
  }
  return UNKNOWN;
}

function introspectZodObject(
  def: Record<string, unknown>,
  seen: WeakSet<object>
): IntrospectedType {
  const shape = zodShape(def);
  if (shape === undefined) return UNKNOWN;
  const fields: string[] = [];
  let pure = true;
  for (const [key, entry] of Object.entries(shape)) {
    const field = introspectZodField(key, entry, seen);
    if (!field.pure) pure = false;
    fields.push(field.ts);
  }
  return { ts: `{\n${fields.join("\n")}\n}`, pure };
}

function introspectZodTuple(
  def: Record<string, unknown>,
  seen: WeakSet<object>
): IntrospectedType {
  const items = def["items"];
  if (!Array.isArray(items)) return UNKNOWN;
  const parts = items.map((item) => introspect(item, seen));
  return {
    ts: `[${parts.map((p) => p.ts).join(", ")}]`,
    pure: parts.every((p) => p.pure),
  };
}

function introspectZodRecord(
  def: Record<string, unknown>,
  seen: WeakSet<object>
): IntrospectedType {
  const valueType = introspect(
    (def as { valueType?: unknown }).valueType ?? def["value"],
    seen
  );
  return { ts: `Record<string, ${valueType.ts}>`, pure: valueType.pure };
}

function introspectZodUnion(
  def: Record<string, unknown>,
  seen: WeakSet<object>
): IntrospectedType {
  const options = def["options"];
  if (!Array.isArray(options)) return UNKNOWN;
  return unionOf(options.map((o) => introspect(o, seen)));
}

function introspectZodIntersection(
  def: Record<string, unknown>,
  seen: WeakSet<object>
): IntrospectedType {
  const left = introspect(def["left"], seen);
  const right = introspect(def["right"], seen);
  return { ts: `${left.ts} & ${right.ts}`, pure: left.pure && right.pure };
}

export function introspectZod(
  schema: Record<string, unknown>,
  seen: WeakSet<object>
): IntrospectedType {
  const def = zodDef(schema);
  if (def === undefined) return UNKNOWN;
  const norm = zodNorm(def);

  const scalar = SCALARS[norm];
  if (scalar !== undefined) return { ts: scalar, pure: true };

  switch (norm) {
    case "literal":
      return { ts: literalTs(def["value"] ?? def["literal"]), pure: true };
    case "enum":
      return introspectZodEnum(def);
    case "optional":
    case "default": {
      const inner = introspect(def["innerType"], seen);
      return { ts: `${inner.ts} | undefined`, pure: inner.pure };
    }
    case "nullable": {
      const inner = introspect(def["innerType"], seen);
      return { ts: `${inner.ts} | null`, pure: inner.pure };
    }
    case "nullish": {
      const inner = introspect(def["innerType"], seen);
      return { ts: `${inner.ts} | null | undefined`, pure: inner.pure };
    }
    case "array": {
      const element = introspect((def as { element?: unknown }).element, seen);
      return { ts: `ReadonlyArray<${element.ts}>`, pure: element.pure };
    }
    case "tuple":
      return introspectZodTuple(def, seen);
    case "object":
      return introspectZodObject(def, seen);
    case "record":
      return introspectZodRecord(def, seen);
    case "union":
    case "discriminatedunion":
      return introspectZodUnion(def, seen);
    case "intersection":
      return introspectZodIntersection(def, seen);
    case "effects": {
      const effect = (def as { effect?: { type?: string } }).effect;
      if (effect?.type === "transform") return { ts: "unknown", pure: false };
      return introspect(def["innerType"], seen);
    }
    case "pipe": {
      const inner = introspect(def["in"], seen);
      return { ts: inner.ts, pure: false };
    }
    default:
      return UNKNOWN;
  }
}

export function introspectZodField(
  key: string,
  entry: unknown,
  seen: WeakSet<object>
): { ts: string; pure: boolean } {
  const safeKey = JSON.stringify(key);
  const def = isRecord(entry) ? zodDef(entry) : undefined;
  const norm = def === undefined ? "" : zodNorm(def);
  if (
    norm === "optional" ||
    norm === "default" ||
    norm === "nullish" ||
    (isRecord(entry) && (entry as { isOptional?: unknown }).isOptional === true)
  ) {
    const inner = introspect(
      isRecord(entry)
        ? ((zodDef(entry)?.["innerType"] ?? entry) as unknown)
        : entry,
      seen
    );
    return { ts: `readonly ${safeKey}?: ${inner.ts};`, pure: inner.pure };
  }
  const inner = introspect(entry, seen);
  return { ts: `readonly ${safeKey}: ${inner.ts};`, pure: inner.pure };
}
