// Basic-auth middleware: parse `Authorization: Basic`, then check the
// credentials against a users map (compared in constant time) or a custom
// verifier. Failures answer 401 with a `WWW-Authenticate` challenge.

import { defineMiddleware, type Middleware } from "./define-middleware";
import type { HttpContext } from "../pipeline/context";

export interface BasicAuthVerify {
  /** Check a user/password pair (sync or async). */
  verify: (user: string, pass: string) => boolean | Promise<boolean>;
  users?: never;
  /** Challenge realm (default "Restricted"). */
  realm?: string;
}

export interface BasicAuthUsers {
  /** Known users mapped to their passwords. */
  users: Record<string, string>;
  verify?: never;
  /** Challenge realm (default "Restricted"). */
  realm?: string;
}

export type BasicAuthOptions = BasicAuthVerify | BasicAuthUsers;

const DEFAULT_REALM = "Restricted";

function decodeBase64(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function credentialsOf(
  ctx: HttpContext
): { user: string; pass: string } | undefined {
  const header =
    ctx.request.headers.get("authorization") ?? ctx.headers["authorization"];
  if (header === undefined) return undefined;
  const separator = header.indexOf(" ");
  if (separator === -1) return undefined;
  const scheme = header.slice(0, separator);
  const encoded = header.slice(separator + 1).trim();
  if (scheme.toLowerCase() !== "basic" || encoded === "") return undefined;
  try {
    const decoded = decodeBase64(encoded);
    const colon = decoded.indexOf(":");
    if (colon === -1) return undefined;
    return { user: decoded.slice(0, colon), pass: decoded.slice(colon + 1) };
  } catch {
    return undefined;
  }
}

function constantTimeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let mismatch = a.length ^ b.length;
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return mismatch === 0;
}

function matchesUsers(
  users: Record<string, string>,
  user: string,
  pass: string
): boolean {
  let matched = false;
  for (const [name, expected] of Object.entries(users)) {
    const userMatches = constantTimeEqual(name, user);
    const passMatches = constantTimeEqual(expected, pass);
    matched = (userMatches && passMatches) || matched;
  }
  return matched;
}

function unauthorized(realm: string): Response {
  const safeRealm = realm.replace(/["\\]/g, "");
  return new Response("Unauthorized", {
    status: 401,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "www-authenticate": `Basic realm="${safeRealm}", charset="UTF-8"`,
    },
  });
}

/** Define a Basic-auth middleware (users map or custom verifier). */
export function basicAuth(options: BasicAuthOptions): Middleware {
  const realm = options.realm ?? DEFAULT_REALM;
  return defineMiddleware(async (ctx, next) => {
    const credentials = credentialsOf(ctx);
    if (credentials === undefined) return unauthorized(realm);
    const authorized =
      options.users !== undefined
        ? matchesUsers(options.users, credentials.user, credentials.pass)
        : await options.verify(credentials.user, credentials.pass);
    return authorized ? next() : unauthorized(realm);
  });
}
