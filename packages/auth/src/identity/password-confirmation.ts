// Password confirmation — recent re-authentication gate (M5).
//
// `issuePasswordConfirmation(userId)` returns a signed, purpose-scoped token
// to put in a short-lived cookie; `passwordConfirmation()` middleware rejects
// sensitive routes (403) until that cookie matches `ctx.user`. The confirm
// endpoint itself should call `verifyPassword` and then issue the cookie.

import { error, type Middleware } from "@kwiva/http";

import { signToken, verifyToken } from "./tokens";

const PURPOSE = "password-confirmation";
const DEFAULT_TTL = 3 * 60 * 60;
const DEFAULT_COOKIE = "kwiva_password_confirmed";

export interface PasswordConfirmationOptions {
  readonly secret: string;
  /** Confirmation window in seconds (default 3 hours). */
  readonly ttlSeconds?: number;
  readonly now?: () => number;
  /** Cookie name (default `kwiva_password_confirmed`). */
  readonly cookieName?: string;
  /** Reject when the user is not authenticated (default true). */
  readonly requireUser?: boolean;
  readonly message?: string;
}

export interface PasswordConfirmationCookie {
  readonly name: string;
  readonly value: string;
  /** `Max-Age` in seconds. */
  readonly maxAge: number;
}

/** Mint a confirmation token for `userId` (set it as a cookie). */
export function issuePasswordConfirmation(
  userId: string,
  options: PasswordConfirmationOptions
): PasswordConfirmationCookie {
  const ttl = options.ttlSeconds ?? DEFAULT_TTL;
  return {
    name: options.cookieName ?? DEFAULT_COOKIE,
    value: signToken(userId, {
      secret: options.secret,
      purpose: PURPOSE,
      ttlSeconds: ttl,
      ...(options.now !== undefined ? { now: options.now } : {}),
    }),
    maxAge: ttl,
  };
}

/** Check a raw cookie value against the current user (no throw). */
export function hasPasswordConfirmation(
  value: string | undefined,
  userId: string | undefined,
  options: PasswordConfirmationOptions
): boolean {
  if (value === undefined || value === "" || userId === undefined) {
    return false;
  }
  const payload = verifyToken(value, {
    secret: options.secret,
    purpose: PURPOSE,
    ttlSeconds: options.ttlSeconds ?? DEFAULT_TTL,
    ...(options.now !== undefined ? { now: options.now } : {}),
  });
  return payload !== null && payload.sub === userId;
}

/** Middleware: require a fresh password confirmation. */
export function passwordConfirmation(
  options: PasswordConfirmationOptions
): Middleware {
  const cookieName = options.cookieName ?? DEFAULT_COOKIE;
  return {
    step: async (ctx, next) => {
      const requireUser = options.requireUser ?? true;
      if (ctx.user === null && requireUser) {
        return error("UNAUTHORIZED", "Authentication required");
      }
      if (
        !hasPasswordConfirmation(ctx.cookies[cookieName], ctx.user?.id, options)
      ) {
        return error(
          "FORBIDDEN",
          options.message ?? "Password confirmation required"
        );
      }
      return next();
    },
  };
}
