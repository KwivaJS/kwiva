// Email verification — signed token → `markVerified` (M5).
//
// `send(user)` mints the token and hands it to the app (mail); `verify(token)`
// checks purpose/expiry and delegates the state change. A configurable
// `isVerified` predicate feeds the `verified` middleware.

import { error, type Middleware } from "@kwiva/http";

import { signToken, verifyToken, type TokenPayload } from "./tokens";

const PURPOSE = "email-verification";
const DEFAULT_TTL = 24 * 60 * 60;

export interface VerifiedUser {
  readonly id: string;
  readonly emailVerifiedAt?: unknown;
}

export interface EmailVerificationOptions<TUser extends VerifiedUser> {
  readonly secret: string;
  readonly ttlSeconds?: number;
  readonly now?: () => number;
  /** Resolve the user a token points at. */
  readonly findUser: (id: string) => Promise<TUser | null> | TUser | null;
  /** Persist the verified state (explicit `now` default). */
  readonly markVerified: (user: TUser) => Promise<void> | void;
  /** Mail hook (`token` + optional absolute URL). */
  readonly onSend?: (user: TUser, token: string) => Promise<void> | void;
}

export interface EmailVerifier<TUser extends VerifiedUser> {
  /** Mint a token for `user` (no side effects). */
  tokenFor(user: Pick<TUser, "id">): string;
  /** Mint + invoke `onSend`. */
  send(user: TUser): Promise<{ user: TUser; token: string }>;
  /** Verify a token; marks the user verified on success. */
  verify(token: string): Promise<TUser | null>;
  /** Verify without mutating (token introspection). */
  inspect(token: string): TokenPayload | null;
}

/** Default predicate for `emailVerifiedAt`-style records. */
export function isEmailVerified(user: { emailVerifiedAt?: unknown }): boolean {
  return user.emailVerifiedAt !== undefined && user.emailVerifiedAt !== null;
}

/** Create an email-verification flow. */
export function createEmailVerifier<TUser extends VerifiedUser>(
  options: EmailVerificationOptions<TUser>
): EmailVerifier<TUser> {
  const tokenOptions = {
    secret: options.secret,
    purpose: PURPOSE,
    ttlSeconds: options.ttlSeconds ?? DEFAULT_TTL,
    ...(options.now !== undefined ? { now: options.now } : {}),
  };
  const inspect = (token: string): TokenPayload | null =>
    verifyToken(token, tokenOptions);

  return {
    inspect,
    tokenFor(user) {
      if (user.id === "") {
        throw new TypeError("email verification requires a user id");
      }
      return signToken(user.id, tokenOptions);
    },
    async send(user) {
      const token = this.tokenFor(user);
      if (options.onSend !== undefined) await options.onSend(user, token);
      return { user, token };
    },
    async verify(token) {
      const payload = inspect(token);
      if (payload === null) return null;
      const user = await options.findUser(payload.sub);
      if (user === null) return null;
      await options.markVerified(user);
      return user;
    },
  };
}

export interface VerifiedOptions {
  /** Predicate over `ctx.user` (default: `emailVerifiedAt` present). */
  readonly isVerified?: (user: Record<string, unknown>) => boolean;
  /** Error message for unverified users. */
  readonly message?: string;
}

/** Middleware: 403 unless `ctx.user` satisfies `isVerified`. */
export function verified(options: VerifiedOptions = {}): Middleware {
  const predicate =
    options.isVerified ??
    ((user: { emailVerifiedAt?: unknown }) => isEmailVerified(user));
  return {
    step: async (ctx, next) => {
      if (ctx.user === null) {
        return error("UNAUTHORIZED", "Authentication required");
      }
      if (!predicate(ctx.user as Record<string, unknown>)) {
        return error(
          "FORBIDDEN",
          options.message ?? "Email address is not verified"
        );
      }
      return next();
    },
  };
}
