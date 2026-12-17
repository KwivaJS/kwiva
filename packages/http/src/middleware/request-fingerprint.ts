// Request fingerprint: a deterministic SHA-256 over selected request
// components. Useful for idempotency keys, cache partitioning and abuse
// heuristics. It is not a secret and not a substitute for authentication:
// every component is client-controlled.
//
// Digest input (documented so it stays stable across versions):
//
//   kwiva-fingerprint-v1
//   <component>=<value>          (one line per included component)
//
// Components are always emitted in canonical order (ip, method, path,
// userAgent) regardless of the order given in `include`, so the same set of
// components always produces the same digest.

import type { HttpContext } from "../pipeline/context";

export type FingerprintComponent = "ip" | "method" | "path" | "userAgent";

export interface RequestFingerprintOptions {
  /** Components to hash, in any order (default: all four). */
  include?: FingerprintComponent[];
}

/** Canonical component order; `include` order never changes the digest. */
const ORDER: readonly FingerprintComponent[] = [
  "ip",
  "method",
  "path",
  "userAgent",
];

/** Payload format version, prefixed to every digest input. */
const FORMAT = "kwiva-fingerprint-v1";

function componentValue(
  ctx: HttpContext,
  component: FingerprintComponent
): string {
  switch (component) {
    case "ip":
      return ctx.ip;
    case "method":
      return ctx.request.method.toUpperCase();
    case "path":
      return new URL(ctx.request.url).pathname;
    case "userAgent":
      return (
        ctx.headers["user-agent"] ?? ctx.request.headers.get("user-agent") ?? ""
      );
  }
}

/** SHA-256 hex digest of a deterministic request fingerprint. */
export async function requestFingerprint(
  ctx: HttpContext,
  options: RequestFingerprintOptions = {}
): Promise<string> {
  const include = new Set(options.include ?? ORDER);
  const lines = [FORMAT];
  for (const component of ORDER) {
    if (include.has(component))
      lines.push(`${component}=${componentValue(ctx, component)}`);
  }
  const bytes = new TextEncoder().encode(lines.join("\n"));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}
