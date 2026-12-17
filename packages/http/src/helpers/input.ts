// Request input helpers for values that are not covered by a `v` contract:
// raw query strings, path params, headers and cookies. Validated input should
// still go through the contract schemas.
//
// `numeric`/`integer`/`clamp`/`first` are re-exported from `@kwivajs/core` so
// handlers have one import for both.

export { clamp, first, integer, numeric } from "@kwivajs/core";

const TRUTHY = new Set(["true", "1", "on", "yes"]);
const FALSY = new Set(["false", "0", "off", "no"]);

/**
 * Coerce a query/header/form value to a boolean. Booleans and 1/0 pass
 * through; "true"/"1"/"on"/"yes" are true, "false"/"0"/"off"/"no"/"" false.
 * Anything else returns `fallback`.
 */
export function bool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "") return false;
    if (TRUTHY.has(normalized)) return true;
    if (FALSY.has(normalized)) return false;
  }
  return fallback;
}

/**
 * Normalize a repeated or comma-separated parameter to a string list:
 * `stringList("a,b") === ["a", "b"]`, `stringList(["a", "b"]) === ["a", "b"]`.
 * Empty entries are dropped.
 */
export function stringList(value: unknown): string[] {
  const parts = Array.isArray(value) ? value : [value];
  return parts
    .flatMap((part) => (typeof part === "string" ? part.split(",") : []))
    .map((part) => part.trim())
    .filter((part) => part !== "");
}
