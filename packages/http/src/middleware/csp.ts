// Content-Security-Policy middleware. Directives accept camelCase or kebab
// keys; `true` emits a bare directive (`upgrade-insecure-requests`), arrays
// join with spaces, and `false`/`undefined` drop the directive. A per-request
// nonce is stored in a WeakMap so the renderer can reuse it later
// (`cspNonceFor(ctx)`).

import { defineMiddleware, type Middleware } from "./define-middleware";
import type { HttpContext } from "../pipeline/context";

export type CspDirectiveValue =
  string | readonly string[] | true | false | undefined;

export interface CspOptions {
  directives: Record<string, CspDirectiveValue>;
  /**
   * Nonce added to `script-src`: a fixed string, a resolver, or `true` to
   * generate one per request.
   */
  nonce?: string | ((ctx: HttpContext) => string) | true;
}

const nonces = new WeakMap<object, string>();

/** The nonce resolved for this request, when CSP issued one. */
export function cspNonceFor(ctx: object): string | undefined {
  return nonces.get(ctx);
}

function directiveName(key: string): string {
  return key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
}

function directiveValue(
  key: string,
  value: CspDirectiveValue
): string | undefined {
  const name = directiveName(key);
  if (value === undefined || value === false) return undefined;
  if (value === true) return name;
  const joined = Array.isArray(value) ? value.join(" ") : value;
  return joined === "" ? name : `${name} ${joined}`;
}

function generateNonce(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

function resolveNonce(
  ctx: HttpContext,
  nonce: CspOptions["nonce"]
): string | undefined {
  if (nonce === undefined) return undefined;
  if (nonce === true) return generateNonce();
  return typeof nonce === "function" ? nonce(ctx) : nonce;
}

function serialize(
  directives: Record<string, CspDirectiveValue>,
  nonce: string | undefined
): string {
  const parts: string[] = [];
  let scriptSrc = false;
  for (const [key, value] of Object.entries(directives)) {
    const serialized = directiveValue(key, value);
    if (serialized === undefined) continue;
    if (nonce !== undefined && directiveName(key) === "script-src") {
      scriptSrc = true;
      parts.push(`${serialized} 'nonce-${nonce}'`);
      continue;
    }
    parts.push(serialized);
  }
  if (nonce !== undefined && !scriptSrc) {
    parts.push(`script-src 'nonce-${nonce}'`);
  }
  return parts.join("; ");
}

/** Define a Content-Security-Policy middleware. */
export function csp(options: CspOptions): Middleware {
  return defineMiddleware((ctx, next) => {
    const nonce = resolveNonce(ctx, options.nonce);
    if (nonce !== undefined) nonces.set(ctx, nonce);
    ctx.header("Content-Security-Policy", serialize(options.directives, nonce));
    return next();
  });
}
