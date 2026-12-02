import { emailPassword } from "@kwiva/auth";
import { defineConfig } from "@kwiva/core";

import { helpdeskCreateUser } from "../app/auth";

// `auth` — owned by @kwiva/auth (AuthConfig). `env` holds ENV VAR NAMES for
// adapter credentials; the file never stores secrets. The loader applies
// AUTH_* overrides (AUTH_SESSION_SECRET, AUTH_SESSION_MAX_AGE, …).
export default defineConfig({
  /** Session engine: "core" (built-in) or "better-auth" (opt-in adapter). */
  driver: "core",
  /** Names of env vars an adapter reads; no literal credentials go here. */
  env: {
    sessionSecret: "AUTH_SESSION_SECRET",
  },
  /** Identity providers. `emailPassword()` is a config descriptor, not a factory. */
  providers: [emailPassword()],
  session: {
    /**
     * HMAC signing secret. Insecure local placeholder only — set
     * AUTH_SESSION_SECRET (32+ random chars) for any real deployment.
     */
    secret: "dev-only-insecure-placeholder",
    /** Lifetime in seconds: 7 days. Override with AUTH_SESSION_MAX_AGE. */
    maxAge: 60 * 60 * 24 * 7,
    cookie: {
      /** Cookie name (default "kwiva_session"). */
      name: "kwiva_session",
      /** Not readable from JS. */
      httpOnly: true,
      /** Set true only behind HTTPS. */
      secure: false,
      /** CSRF-safe default for a first-party app. */
      sameSite: "lax" as const,
      /** Path scope. */
      path: "/",
      /** Domain scope; undefined means the current host. */
      domain: undefined,
    },
  },
  /** Enables POST /auth/register with the app-supplied persistence hook. */
  register: {
    createUser: helpdeskCreateUser,
    /** Minimum accepted password length. */
    minPasswordLength: 8,
  },
  /** Presence enables long-lived remember-me sessions (365 days). */
  remember: {
    maxAge: 60 * 60 * 24 * 365,
    cookie: {
      name: "kwiva_remember",
      httpOnly: true,
      secure: false,
      sameSite: "lax" as const,
      path: "/",
      domain: undefined,
    },
  },
  /** Login lockout window; override with AUTH_RATE_LIMIT_LOGIN_MAX / _WINDOW_MS. */
  rateLimit: {
    login: { max: 5, windowMs: 60_000 },
  },
  /**
   * Trust forwarded client-IP headers for rate limiting. false (default)
   * never trusts client-controlled proxy headers; a number trusts that many
   * proxy hops.
   */
  trustProxy: false,
});
