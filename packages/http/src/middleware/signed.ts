// Signed routes and URLs (W4-05, ADR-0145).
//
// HMAC-SHA256 over `METHOD\nPATH\nEXPIRES\nSELECTED_PARAMS`:
//
//   signedUrl("/orders/:id", { id: 7 }, { secret, expires: 300 })
//     → /orders/7?expires=…&signature=…
//
// The query form (`expires`, `signature`) makes URLs shareable; the header
// form (`x-kwiva-signature: expires=…&signature=…`) suits programmatic
// requests. The secret is a middleware option: apps resolve it from an env
// ref and pass the value in. Verification is constant-time and never
// distinguishes "tampered" from "expired" on the wire.

import { KwivaError } from "@kwivajs/core";

import type { HttpContext } from "../pipeline/context";
import { defineMiddleware, type Middleware } from "./define-middleware";
import { constantTimeEqual, hmacSha256Hex } from "./signature";

/** Query/header field carrying the expiry (unix seconds). */
export const SIGNATURE_EXPIRES = "expires";
/** Query/header field carrying the hex HMAC. */
export const SIGNATURE_VALUE = "signature";
/** Default header for the programmatic form. */
export const SIGNATURE_HEADER = "x-kwiva-signature";

/** Value accepted in a route param map. */
export type SignedParamValue = string | number | boolean | undefined | null;

/** Shared signing options. */
export interface SignatureOptions {
  /** Signing secret (apps pass an env-ref-resolved value). */
  secret: string;
  /** Query params folded into the signature (default: all). */
  params?: string[] | "all";
  /** Header carrying the header form (default `x-kwiva-signature`). */
  header?: string;
}

export interface SignedUrlOptions extends SignatureOptions {
  /** Lifetime in seconds, or an absolute unix timestamp with `absolute`. */
  expires: number;
  /** Treat `expires` as an absolute unix timestamp instead of a lifetime. */
  absolute?: boolean;
  /** HTTP method the URL will be used with (default GET). */
  method?: string;
  /** Clock override in milliseconds (tests). */
  now?: number;
}

export interface SignedMiddlewareOptions extends SignatureOptions {
  /** Clock skew allowance in seconds (default 0). */
  tolerance?: number;
  /** Clock override in milliseconds (tests). */
  now?: () => number;
}

interface SignatureMaterial {
  expires: number;
  signature: string;
  entries: Array<[string, string]>;
}

function fillPath(
  route: string,
  params: Record<string, SignedParamValue>
): { pathname: string; used: Set<string> } {
  const used = new Set<string>();
  const pathname = route
    .split("/")
    .map((segment) => {
      if (!segment.startsWith(":")) return segment;
      const key = segment.slice(1);
      const value = params[key];
      if (value === undefined || value === null) {
        throw new KwivaError(
          "INTERNAL",
          `signed route "${route}" requires param "${key}"`
        );
      }
      used.add(key);
      return encodeURIComponent(String(value));
    })
    .join("/");
  return {
    pathname: pathname.startsWith("/") ? pathname : `/${pathname}`,
    used,
  };
}

function queryEntries(
  params: Record<string, SignedParamValue>,
  used: Set<string>
): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(params)) {
    if (used.has(key) || value === undefined || value === null) continue;
    entries.push([key, String(value)]);
  }
  return entries;
}

function paramsBlock(
  entries: ReadonlyArray<[string, string]>,
  names: string[] | "all"
): string {
  const selected =
    names === "all" ? entries : entries.filter(([key]) => names.includes(key));
  return [...selected]
    .sort(([aKey, aValue], [bKey, bValue]) =>
      aKey === bKey
        ? aValue < bValue
          ? -1
          : aValue > bValue
            ? 1
            : 0
        : aKey < bKey
          ? -1
          : 1
    )
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`
    )
    .join("&");
}

function payloadOf(
  method: string,
  pathname: string,
  expires: number,
  entries: ReadonlyArray<[string, string]>,
  names: string[] | "all"
): string {
  return [
    method.toUpperCase(),
    pathname,
    String(expires),
    paramsBlock(entries, names),
  ].join("\n");
}

/**
 * Build a signed URL path for a route template. Params consumed by `:name`
 * segments fill the path; the rest become signed query params. Async because
 * HMAC goes through Web Crypto.
 */
export async function signedUrl(
  route: string,
  params: Record<string, SignedParamValue> = {},
  options: SignedUrlOptions
): Promise<string> {
  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  const expires =
    options.absolute === true
      ? Math.floor(options.expires)
      : nowSeconds + Math.floor(options.expires);
  const { pathname, used } = fillPath(route, params);
  const entries = queryEntries(params, used);
  const signature = await hmacSha256Hex(
    options.secret,
    payloadOf(
      options.method ?? "GET",
      pathname,
      expires,
      entries,
      options.params ?? "all"
    )
  );
  const search = new URLSearchParams();
  for (const [key, value] of entries) search.append(key, value);
  search.set(SIGNATURE_EXPIRES, String(expires));
  search.set(SIGNATURE_VALUE, signature);
  return `${pathname}?${search.toString()}`;
}

function materialOf(
  ctx: HttpContext,
  url: URL,
  options: SignedMiddlewareOptions
): SignatureMaterial | undefined {
  const header =
    ctx.headers[(options.header ?? SIGNATURE_HEADER).toLowerCase()];
  const source =
    header === undefined || header === ""
      ? url.searchParams
      : new URLSearchParams(header);
  const rawExpires = source.get(SIGNATURE_EXPIRES);
  const signature = source.get(SIGNATURE_VALUE);
  if (rawExpires === null || signature === null || signature === "") {
    return undefined;
  }
  const expires = Number(rawExpires);
  if (!Number.isFinite(expires)) return undefined;
  const entries: Array<[string, string]> = [];
  for (const [key, value] of url.searchParams) {
    if (key === SIGNATURE_EXPIRES || key === SIGNATURE_VALUE) continue;
    entries.push([key, value]);
  }
  return { expires, signature, entries };
}

function invalid(message: string): KwivaError {
  return new KwivaError("FORBIDDEN", message);
}

/** True when the `signed()` middleware verified this request. */
export function signedRequest(ctx: HttpContext): boolean {
  return ctx.store["signed"] === true;
}

/**
 * Verify the signature on a request without throwing (query or header form).
 * Shared by `signed()` and maintenance-mode's internal-call bypass.
 */
export async function hasValidSignature(
  ctx: HttpContext,
  options: SignedMiddlewareOptions
): Promise<boolean> {
  const url = new URL(ctx.request.url);
  const material = materialOf(ctx, url, options);
  if (material === undefined) return false;
  const nowSeconds = Math.floor((options.now?.() ?? Date.now()) / 1000);
  if (material.expires < nowSeconds - (options.tolerance ?? 0)) return false;
  const expected = await hmacSha256Hex(
    options.secret,
    payloadOf(
      ctx.request.method,
      url.pathname,
      material.expires,
      material.entries,
      options.params ?? "all"
    )
  );
  return constantTimeEqual(expected, material.signature);
}

/** Verify signed requests (query or header form) on a route. */
export function signed(options: SignedMiddlewareOptions): Middleware {
  return defineMiddleware(async (ctx, next) => {
    if (!(await hasValidSignature(ctx, options))) {
      throw invalid("Invalid or expired signature");
    }
    ctx.store["signed"] = true;
    return next();
  });
}
