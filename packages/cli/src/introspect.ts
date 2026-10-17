// Schema introspection — Standard Schema → TypeScript type strings
// (M4, batch 4.1, codegen).
//
// The route tree needs STATIC input/output types, but controllers register
// imperatively (types erase at collection). Codegen therefore walks the
// runtime schemas (valibot default, zod best-effort — duck-typed, no
// imports) and emits interfaces. Anything unrecognized (lazy schemas,
// custom Standard Schemas, cycles) degrades to `unknown` — calls still run,
// types arrive where recovery is exact.
//
// Output purity: a `transform`/`raw_transform` anywhere in the chain makes
// the OUTPUT `unknown` (the wire shape differs); input stays precise.
// `optional`/`fallback` WITH a default are required on output.

/** Introspection outcome for one schema. */
export interface IntrospectedType {
  /** TypeScript type expression. */
  readonly ts: string;
  /** False when a transform makes the output differ. */
  readonly pure: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function vendorOf(schema: unknown): string | undefined {
  if (!isRecord(schema)) return undefined;
  const standard = schema["~standard"];
  if (!isRecord(standard)) return undefined;
  return typeof standard["vendor"] === "string"
    ? (standard["vendor"] as string)
    : undefined;
}

const UNKNOWN: IntrospectedType = { ts: "unknown", pure: true };

/**
 * Introspect a schema to a TS type expression. `seen` guards recursive
 * schemas (cycles degrade to `unknown`).
 */
export function introspect(
  schema: unknown,
  seen: WeakSet<object> = new WeakSet()
): IntrospectedType {
  if (!isRecord(schema)) return UNKNOWN;
  if (seen.has(schema)) return UNKNOWN;
  seen.add(schema);
  const vendor = vendorOf(schema);
  if (vendor === "valibot") return introspectValibot(schema, seen);
  if (vendor === "zod") return introspectZod(schema, seen);
  return UNKNOWN;
}

function unionOf(types: IntrospectedType[]): IntrospectedType {
  const parts = types.map((type) => type.ts);
  const unique = [...new Set(parts)];
  const pure = types.every((type) => type.pure);
  if (unique.length === 0) return UNKNOWN;
  if (unique.length === 1) return { ts: unique[0] as string, pure };
  return {
    ts: unique
      .map((part) => (part.includes("|") ? `(${part})` : part))
      .join(" | "),
    pure,
  };
}

function literalTs(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    value === null
  ) {
    return String(value);
  }
  if (typeof value === "bigint") return `${String(value)}n`;
  if (value === undefined) return "undefined";
  return "unknown";
}

// ---------------------------------------------------------------------------
// Valibot
// ---------------------------------------------------------------------------

function hasTransformPipe(schema: Record<string, unknown>): boolean {
  const pipe = schema["pipe"];
  if (!Array.isArray(pipe)) return false;
  return pipe.some(
    (item) =>
      isRecord(item) &&
      (item["type"] === "transform" || item["type"] === "raw_transform")
  );
}

function introspectValibot(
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

  switch (type) {
    case "string":
    case "string_format":
      return wrap("string");
    case "number":
    case "nan":
      return wrap("number");
    case "boolean":
      return wrap("boolean");
    case "bigint":
      return wrap("bigint");
    case "date":
      return wrap("Date");
    case "blob":
      return wrap("Blob");
    case "symbol":
      return wrap("symbol");
    case "undefined":
    case "void":
      return wrap("undefined");
    case "null":
      return wrap("null");
    case "never":
      return wrap("never");
    case "unknown":
    case "any":
      return wrap("unknown");
    case "literal":
      return wrap(literalTs(schema["literal"]));
    case "enum":
      return unionOf(
        Object.values((schema["enum"] ?? {}) as Record<string, unknown>).map(
          (value) => ({ ts: literalTs(value), pure: true })
        )
      );
    case "picklist": {
      const options = schema["options"];
      if (!Array.isArray(options)) return UNKNOWN;
      return unionOf(
        options.map((option) => ({
          ts: literalTs(
            isRecord(option) ? (option["value"] ?? option) : option
          ),
          pure: true,
        }))
      );
    }
    case "optional":
    case "nullish":
    case "nullable": {
      const wrapped = schema["wrapped"];
      const inner = introspect(wrapped, seen);
      const suffix = type === "nullable" ? " | null" : " | null | undefined";
      return { ts: `${inner.ts}${suffix}`, pure: inner.pure && !impure };
    }
    case "non_nullable":
    case "non_nullish":
    case "non_optional": {
      const inner = introspect(schema["wrapped"], seen);
      return { ts: inner.ts, pure: inner.pure && !impure };
    }
    case "fallback":
      // Props spread into the wrapper; `fallback` key marks input-optional.
      return wrap("unknown", true);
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
    case "map":
      return wrap("Map<unknown, unknown>");
    case "set":
      return wrap("Set<unknown>");
    case "union":
    case "variant": {
      const options = schema["options"];
      if (!Array.isArray(options)) return UNKNOWN;
      const parts = options.map((option) => introspect(option, seen));
      const combined = unionOf(parts);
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
    case "object": {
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
    default:
      return UNKNOWN;
  }
}

/** One object field: optionality from optional-ish wrappers + fallback. */
function introspectField(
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

// ---------------------------------------------------------------------------
// Zod (v3 `_def`, v4 `_zod` — duck-typed, best-effort)
// ---------------------------------------------------------------------------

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

function introspectZod(
  schema: Record<string, unknown>,
  seen: WeakSet<object>
): IntrospectedType {
  const def = zodDef(schema);
  if (def === undefined) return UNKNOWN;
  const rawType = def["type"] ?? def["typeName"];
  const type = typeof rawType === "string" ? rawType : "";
  const norm = type
    .replace(/^Zod/, "")
    .replace(/^([a-z])/, (c) => c.toLowerCase());

  switch (norm) {
    case "string":
      return { ts: "string", pure: true };
    case "number":
    case "nan":
      return { ts: "number", pure: true };
    case "boolean":
      return { ts: "boolean", pure: true };
    case "bigint":
      return { ts: "bigint", pure: true };
    case "date":
      return { ts: "Date", pure: true };
    case "literal": {
      const value = def["value"] ?? def["literal"];
      return { ts: literalTs(value), pure: true };
    }
    case "enum": {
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
    case "undefined":
    case "void":
      return { ts: "undefined", pure: true };
    case "null":
      return { ts: "null", pure: true };
    case "never":
      return { ts: "never", pure: true };
    case "unknown":
    case "any":
      return { ts: "unknown", pure: true };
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
    case "tuple": {
      const items = def["items"];
      if (!Array.isArray(items)) return UNKNOWN;
      const parts = items.map((item) => introspect(item, seen));
      return {
        ts: `[${parts.map((p) => p.ts).join(", ")}]`,
        pure: parts.every((p) => p.pure),
      };
    }
    case "object": {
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
    case "record": {
      const valueType = introspect(
        (def as { valueType?: unknown }).valueType ?? def["value"],
        seen
      );
      return { ts: `Record<string, ${valueType.ts}>`, pure: valueType.pure };
    }
    case "union":
    case "discriminatedunion": {
      const options = def["options"];
      if (!Array.isArray(options)) return UNKNOWN;
      return unionOf(options.map((o) => introspect(o, seen)));
    }
    case "intersection": {
      const left = introspect(def["left"], seen);
      const right = introspect(def["right"], seen);
      return { ts: `${left.ts} & ${right.ts}`, pure: left.pure && right.pure };
    }
    case "effects": {
      const effect = (def as { effect?: { type?: string } }).effect;
      if (effect?.type === "transform") return { ts: "unknown", pure: false };
      return introspect(def["innerType"], seen);
    }
    case "pipe": {
      const inner = introspect(def["in"], seen);
      return { ts: inner.ts, pure: false };
    }
    case "lazy":
      return UNKNOWN;
    default:
      return UNKNOWN;
  }
}

function introspectZodField(
  key: string,
  entry: unknown,
  seen: WeakSet<object>
): { ts: string; pure: boolean } {
  const safeKey = JSON.stringify(key);
  const def = isRecord(entry) ? zodDef(entry) : undefined;
  const rawType = def?.["type"] ?? def?.["typeName"];
  const norm =
    typeof rawType === "string"
      ? rawType.replace(/^Zod/, "").replace(/^([a-z])/, (c) => c.toLowerCase())
      : "";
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
