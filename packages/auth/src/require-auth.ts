// requireAuth — session middleware (M5).
//
// Extracts the session from the request cookie, resolves the user via the
// user store, and attaches `ctx.session`/`ctx.user`; short-circuits to the
// standard `UNAUTHORIZED` error (via http's `error()`) when absent.
// Pure-options factory so `make:` scaffolds (M8) can wrap it. Unset options
// fall back to the `auth` config section (`src/config/auth.ts`, validated);
// unset `store` falls back to the shared memory store (single-process only).

import type { ConfigDefinition, Session, User } from "@kwiva/core";
import { error, type Middleware } from "@kwiva/http";

import {
  validateAuthConfig,
  type AuthConfig,
  type AuthCookieOptions,
} from "./auth-config";
import {
  defaultSessionStore,
  getSession,
  type SessionStore,
  type UserStore,
} from "./session";

export interface RequireAuthOptions {
  /** HMAC secret (default: `auth.session.secret` from app config). */
  secret?: string;
  /** Lifetime in seconds (default: `auth.session.maxAge` from app config). */
  maxAge?: number;
  cookie?: AuthCookieOptions;
  /** Session persistence (default: shared memory store). */
  store?: SessionStore;
  /**
   * User resolution. When provided, unknown user ids short-circuit to
   * `UNAUTHORIZED`; when omitted, `ctx.user` is the minimal `{ id }`.
   */
  users?: UserStore;
}

function configSection(ctx: {
  context: { config: ConfigDefinition };
}): AuthConfig | undefined {
  const section = ctx.context.config.auth;
  if (section === undefined) return undefined;
  validateAuthConfig(section);
  return section;
}

/** `requireAuth` middleware — attach session/user or short-circuit 401. */
export function requireAuth(options: RequireAuthOptions = {}): Middleware {
  return {
    step: async (ctx, next) => {
      const section = configSection(ctx);
      const secret = options.secret ?? section?.session.secret;
      if (secret === undefined || secret === "") {
        throw new Error(
          "requireAuth: no session secret — pass `secret` or configure `src/config/auth.ts`"
        );
      }
      const maxAge = options.maxAge ?? section?.session.maxAge;
      const cookie = options.cookie ?? section?.session.cookie;
      const session: Session | null = await getSession(ctx.request, {
        secret,
        ...(maxAge !== undefined ? { maxAge } : {}),
        ...(cookie !== undefined ? { cookie } : {}),
        store: options.store ?? defaultSessionStore(),
      });
      if (session === null) {
        return error("UNAUTHORIZED", "Authentication required");
      }
      let user: User;
      if (options.users !== undefined) {
        const found = await options.users.findById(session.userId);
        if (found === null) {
          return error("UNAUTHORIZED", "Authentication required");
        }
        user = found;
      } else {
        user = { id: session.userId };
      }
      return next({ session, user });
    },
  };
}
