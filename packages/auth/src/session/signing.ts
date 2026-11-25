// Session signing — HMAC over the session id + cookie value (de)serialization.
// Also the clock/lifetime seams.

import { constantTimeEqualText, hmacSha256Hex } from "../crypto";
import { DEFAULT_SESSION_MAX_AGE, type SessionOptions } from "./cookies";

export function clock(options: SessionOptions): number {
  return (options.now ?? Date.now)();
}

export function lifetime(options: SessionOptions): number {
  return options.maxAge ?? DEFAULT_SESSION_MAX_AGE;
}

export function signSessionId(sessionId: string, secret: string): string {
  return hmacSha256Hex(sessionId, secret);
}

export function serializeSessionValue(
  sessionId: string,
  secret: string
): string {
  return `${sessionId}.${signSessionId(sessionId, secret)}`;
}

/** Verify a cookie value; returns the session id or null (tampered). */
export function parseSessionValue(
  value: string,
  secret: string
): string | null {
  const dot = value.lastIndexOf(".");
  if (dot === -1) return null;
  const sessionId = value.slice(0, dot);
  const signature = value.slice(dot + 1);
  if (sessionId === "" || signature === "") return null;
  const expected = signSessionId(sessionId, secret);
  return constantTimeEqualText(signature, expected) ? sessionId : null;
}
