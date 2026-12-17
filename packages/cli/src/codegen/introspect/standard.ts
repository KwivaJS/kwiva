// Standard Schema dispatch — vendor detection → valibot/zod introspection.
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

import { isRecord } from "@kwivajs/core";

import type { IntrospectedType } from "./types";
import { introspectValibot } from "./valibot";
import { introspectZod } from "./zod";

export { isRecord };

export function vendorOf(schema: unknown): string | undefined {
  if (!isRecord(schema)) return undefined;
  const standard = schema["~standard"];
  if (!isRecord(standard)) return undefined;
  return typeof standard["vendor"] === "string"
    ? (standard["vendor"] as string)
    : undefined;
}

export const UNKNOWN: IntrospectedType = { ts: "unknown", pure: true };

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

export function unionOf(types: IntrospectedType[]): IntrospectedType {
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

export function literalTs(value: unknown): string {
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
