// Magic link — passwordless one-time login token (M5).
//
// `send(email)` mints a short-lived token (the app mails the URL);
// `verify(token)` returns the user and consumes the token. Session creation
// stays with the caller (`createSession`), so the flow composes with any
// session store/driver.

import {
  createMemoryTokenStore,
  signToken,
  verifyToken,
  type ConsumedTokenStore,
} from "./tokens";

const PURPOSE = "magic-link";
const DEFAULT_TTL = 15 * 60;

export interface MagicLinkUser {
  readonly id: string;
  readonly email?: string;
}

export interface MagicLinkOptions<TUser extends MagicLinkUser> {
  readonly secret: string;
  readonly ttlSeconds?: number;
  readonly now?: () => number;
  readonly findUser: (email: string) => Promise<TUser | null> | TUser | null;
  /** Mail hook (token + optional URL). */
  readonly onSend: (user: TUser, token: string) => Promise<void> | void;
  /** Single-use ledger (default: in-memory). */
  readonly store?: ConsumedTokenStore;
}

export interface MagicLink<TUser extends MagicLinkUser> {
  /** Mint + mail a login token (null when the email is unknown). */
  send(email: string): Promise<{ user: TUser; token: string } | null>;
  /** Consume a token; returns the user exactly once. */
  verify(token: string): Promise<TUser | null>;
}

/** Create a magic-link login flow. */
export function createMagicLink<TUser extends MagicLinkUser>(
  options: MagicLinkOptions<TUser>
): MagicLink<TUser> {
  const store = options.store ?? createMemoryTokenStore();
  const tokenOptions = {
    secret: options.secret,
    purpose: PURPOSE,
    ttlSeconds: options.ttlSeconds ?? DEFAULT_TTL,
    ...(options.now !== undefined ? { now: options.now } : {}),
  };

  return {
    async send(email) {
      const user = await options.findUser(email);
      if (user === null) return null;
      const token = signToken(user.email ?? user.id, tokenOptions);
      await options.onSend(user, token);
      return { user, token };
    },
    async verify(token) {
      const payload = verifyToken(token, tokenOptions);
      if (payload === null) return null;
      if (!store.consume(payload.jti, payload.exp)) return null;
      return options.findUser(payload.sub);
    },
  };
}
