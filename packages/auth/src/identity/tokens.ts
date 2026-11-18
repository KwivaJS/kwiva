// Purpose-scoped signed tokens — password reset, email verification, magic
// links, OAuth state, password confirmation (M5, node:crypto).
//
// Format: `<base64url(json)>.<base64url(hmac-sha256)>`. The payload always
// carries `sub`, `purpose`, `iat`, `exp`, `jti`; verification checks the
// signature, the purpose, and the expiry. Tokens are bearer values — a
// matching `purpose` prevents cross-flow reuse.

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export interface TokenOptions {
  /** HMAC secret (app `auth.session.secret` or a dedicated one). */
  readonly secret: string;
  /** Flow binding (`password-reset`, `email-verification`, …). */
  readonly purpose: string;
  /** Lifetime in seconds (default 1 hour). */
  readonly ttlSeconds?: number;
  /** Clock seam (tests). */
  readonly now?: () => number;
}

export interface TokenPayload {
  readonly sub: string;
  readonly purpose: string;
  readonly iat: number;
  readonly exp: number;
  readonly jti: string;
  readonly [key: string]: unknown;
}

const DEFAULT_TTL = 60 * 60;

function secretOf(options: TokenOptions): string {
  if (options.secret === "") {
    throw new Error("tokens: a non-empty secret is required");
  }
  return options.secret;
}

function sign(input: string, secret: string): string {
  return createHmac("sha256", secret).update(input, "utf8").digest("base64url");
}

/** Sign a token for `subject` (extra claims are preserved). */
export function signToken(
  subject: string,
  options: TokenOptions,
  claims: Record<string, unknown> = {}
): string {
  if (subject === "") {
    throw new Error("signToken: subject must be a non-empty string");
  }
  const now = (options.now ?? Date.now)();
  const payload: TokenPayload = {
    ...claims,
    sub: subject,
    purpose: options.purpose,
    iat: now,
    exp: now + (options.ttlSeconds ?? DEFAULT_TTL) * 1_000,
    jti: randomUUID(),
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  return `${body}.${sign(body, secretOf(options))}`;
}

function isPayload(value: unknown): value is TokenPayload {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.sub === "string" &&
    typeof record.purpose === "string" &&
    typeof record.iat === "number" &&
    typeof record.exp === "number" &&
    typeof record.jti === "string"
  );
}

/** Verify signature + purpose + expiry; malformed/tampered tokens → null. */
export function verifyToken(
  token: string,
  options: TokenOptions
): TokenPayload | null {
  const secret = secretOf(options);
  const dot = token.lastIndexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;
  const body = token.slice(0, dot);
  const provided = token.slice(dot + 1);
  const expected = sign(body, secret);
  const actual = Buffer.from(provided, "utf8");
  const wanted = Buffer.from(expected, "utf8");
  if (actual.length !== wanted.length) return null;
  if (!timingSafeEqual(actual, wanted)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!isPayload(parsed)) return null;
  if (parsed.purpose !== options.purpose) return null;
  if (parsed.exp <= (options.now ?? Date.now)()) return null;
  return parsed;
}

/** Single-use token ledger (swap for Redis/DB across processes). */
export interface ConsumedTokenStore {
  /** Mark a jti consumed; true when it was fresh. */
  consume(jti: string, expiresAt: number): boolean;
  has(jti: string): boolean;
}

/** In-memory ledger with expiry pruning (single process). */
export function createMemoryTokenStore(): ConsumedTokenStore {
  const used = new Map<string, number>();
  return {
    consume(jti: string, expiresAt: number): boolean {
      const now = Date.now();
      for (const [key, exp] of used) {
        if (exp <= now) used.delete(key);
      }
      if (used.has(jti)) return false;
      used.set(jti, expiresAt);
      return true;
    },
    has(jti: string): boolean {
      return used.has(jti);
    },
  };
}

/** Decode a token payload without verifying (diagnostics only). */
export function decodeToken(token: string): TokenPayload | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(token.slice(0, dot), "base64url").toString("utf8")
    );
    return isPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
