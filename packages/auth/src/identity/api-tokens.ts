// API tokens — opaque bearer credentials hashed at rest (M5).
//
// The plaintext is returned exactly once (`kwiva_<base64url>`); only its
// SHA-256 hex digest is stored. `apiTokenAuth` resolves the digest to a user
// and attaches it to the request (no session/cookie involved).

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import type { User } from "@kwiva/core";
import { error, type Middleware } from "@kwiva/http";

export const DEFAULT_TOKEN_PREFIX = "kwiva_";

export interface ApiTokenPair {
  /** Bearer value shown to the user once. */
  readonly plaintext: string;
  /** SHA-256 hex digest (store this). */
  readonly hashed: string;
  /** Display prefix for token listings (`kwiva_ab12`). */
  readonly hint: string;
}

/** Generate a fresh token pair. */
export function generateApiToken(
  prefix: string = DEFAULT_TOKEN_PREFIX
): ApiTokenPair {
  const plaintext = `${prefix}${randomBytes(32).toString("base64url")}`;
  return {
    plaintext,
    hashed: hashApiToken(plaintext),
    hint: plaintext.slice(0, prefix.length + 4),
  };
}

/** SHA-256 hex digest of a bearer token. */
export function hashApiToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Timing-safe digest comparison. */
export function verifyApiToken(token: string, hashed: string): boolean {
  const actual = Buffer.from(hashApiToken(token), "utf8");
  const expected = Buffer.from(hashed, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Extract a bearer token from an `Authorization` header value. */
export function parseBearer(value: string | undefined | null): string | null {
  if (value === undefined || value === null) return null;
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  const token = match?.[1]?.trim();
  return token === undefined || token === "" ? null : token;
}

/** `Authorization` header from a request (case-insensitive). */
export function authorizeHeader(request: Request): string | undefined {
  return request.headers.get("authorization") ?? undefined;
}

export interface ApiTokenAuthOptions {
  /**
   * Resolve the stored digest (and raw token) to a user. Returning null
   * short-circuits to 401 — expired/revoked tokens live here.
   */
  readonly resolve: (
    hashed: string,
    token: string
  ) => Promise<User | null> | User | null;
  /** Header name (default `authorization`). */
  readonly header?: string;
  /** Optional ability hook (`ctx.can`) attached alongside the user. */
  readonly can?: (
    user: User
  ) => (ability: string, resource?: unknown) => boolean;
  readonly message?: string;
}

/** Bearer-token middleware: `apiTokenAuth({ resolve })`. */
export function apiTokenAuth(options: ApiTokenAuthOptions): Middleware {
  const header = options.header ?? "authorization";
  return {
    step: async (ctx, next) => {
      const raw =
        ctx.headers[header] ?? ctx.request.headers.get(header) ?? undefined;
      const token = parseBearer(raw);
      if (token === null) {
        return error("UNAUTHORIZED", options.message ?? "API token required");
      }
      const user = await options.resolve(hashApiToken(token), token);
      if (user === null) {
        return error(
          "UNAUTHORIZED",
          options.message ?? "Invalid or expired API token"
        );
      }
      return next({
        user,
        ...(options.can !== undefined ? { can: options.can(user) } : {}),
      });
    },
  };
}
