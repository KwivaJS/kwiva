// Password reset — signed, single-use, purpose-scoped tokens (M5).
//
// Stateless flow: `request(email)` mints a token (the app mails it);
// `reset(token, password)` verifies it, refuses replay via an in-memory
// consumed-jti set, then delegates the password write. Storage is a seam:
// multi-process deployments swap `usedTokens` for a shared store.

import { hashPassword as defaultHash } from "../session/password";
import {
  createMemoryTokenStore,
  signToken,
  verifyToken,
  type ConsumedTokenStore,
  type TokenPayload,
} from "./tokens";

const PURPOSE = "password-reset";
const DEFAULT_TTL = 60 * 60;

/** Minimal user shape the flow needs. */
export interface PasswordResetUser {
  readonly id: string;
  readonly email?: string;
}

/** Alias kept for the password-reset flow's original export. */
export type PasswordResetTokenStore = ConsumedTokenStore;

/** In-memory store with expiry pruning (single process). */
export const createMemoryPasswordResetStore = createMemoryTokenStore;

export interface PasswordResetOptions<TUser extends PasswordResetUser> {
  readonly secret: string;
  readonly ttlSeconds?: number;
  readonly now?: () => number;
  /** Resolve a user by email (null when unknown). */
  readonly findUser: (email: string) => Promise<TUser | null> | TUser | null;
  /** Resolve a user by id (defaults to `findUser(user.email)` when set). */
  readonly findUserById?: (id: string) => Promise<TUser | null> | TUser | null;
  /** Persist the new password (hash already applied by `reset`). */
  readonly updatePassword: (
    user: TUser,
    password: string
  ) => Promise<void> | void;
  /** Hash override (defaults to the scrypt helper). */
  readonly hashPassword?: (password: string) => Promise<string> | string;
  /** Callback for sending mail (token + optional URL). */
  readonly onRequest?: (user: TUser, token: string) => Promise<void> | void;
  /** Token replay/single-use store (default: in-memory). */
  readonly store?: PasswordResetTokenStore;
  /** Minimum password length (default 8). */
  readonly minLength?: number;
}

export interface PasswordReset<TUser extends PasswordResetUser> {
  /** Mint a reset token for `email` (null when the email is unknown). */
  request(email: string): Promise<{ user: TUser; token: string } | null>;
  /** Verify a token without consuming it. */
  verify(token: string): TokenPayload | null;
  /** Consume the token and write the new password. */
  reset(token: string, password: string): Promise<TUser | null>;
}

/** Create a password-reset flow. */
export function createPasswordReset<TUser extends PasswordResetUser>(
  options: PasswordResetOptions<TUser>
): PasswordReset<TUser> {
  const store = options.store ?? createMemoryPasswordResetStore();
  const hash = options.hashPassword ?? defaultHash;
  const minLength = options.minLength ?? 8;

  const tokenOptions = {
    secret: options.secret,
    purpose: PURPOSE,
    ttlSeconds: options.ttlSeconds ?? DEFAULT_TTL,
    ...(options.now !== undefined ? { now: options.now } : {}),
  };

  return {
    verify(token: string): TokenPayload | null {
      const payload = verifyToken(token, tokenOptions);
      if (payload === null) return null;
      return store.has(payload.jti) ? null : payload;
    },
    async request(email) {
      const user = await options.findUser(email);
      if (user === null) return null;
      const token = signToken(user.email ?? user.id, tokenOptions);
      if (options.onRequest !== undefined) {
        await options.onRequest(user, token);
      }
      return { user, token };
    },
    async reset(token, password) {
      const payload = verifyToken(token, tokenOptions);
      if (payload === null) return null;
      if (password.length < minLength) {
        throw new TypeError(
          `password must be at least ${minLength} characters`
        );
      }
      if (!store.consume(payload.jti, payload.exp)) return null;
      const user =
        options.findUserById !== undefined
          ? await options.findUserById(payload.sub)
          : await options.findUser(payload.sub);
      if (user === null) return null;
      await options.updatePassword(user, await hash(password));
      return user;
    },
  };
}
