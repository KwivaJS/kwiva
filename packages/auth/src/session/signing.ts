// Session signing — HMAC over the session id + cookie value (de)serialization
// (M5, node:crypto). Also the clock/lifetime seams.

import { createHmac, timingSafeEqual } from "node:crypto";

import { DEFAULT_SESSION_MAX_AGE, type SessionOptions } from "./cookies";

export function clock(options: SessionOptions): number {
  return (options.now ?? Date.now)();
}

export function lifetime(options: SessionOptions): number {
  return options.maxAge ?? DEFAULT_SESSION_MAX_AGE;
}

export function signSessionId(sessionId: string, secret: string): string {
  return createHmac("sha256", secret).update(sessionId, "utf8").digest("hex");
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
  const actual = Buffer.from(signature, "utf8");
  const wanted = Buffer.from(expected, "utf8");
  if (actual.length !== wanted.length) return null;
  return timingSafeEqual(actual, wanted) ? sessionId : null;
}
