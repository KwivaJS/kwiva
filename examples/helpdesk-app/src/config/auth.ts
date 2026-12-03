import { emailPassword } from "@kwiva/auth";
import { defineConfig, env } from "@kwiva/core";

import { helpdeskCreateUser } from "../app/auth";

// `auth` — owned by @kwiva/auth (AuthConfig). `env` holds ENV VAR NAMES for
// adapter credentials (checkEnvRefs enforces UPPER_SNAKE, never secrets).
// Values read via keyed `env("VAR", default)`; AUTH_* overrides apply on top.
export default defineConfig({
  /** "core" (built-in) or "better-auth" (opt-in adapter). */
  driver: env("AUTH_DRIVER", "core"),
  /** Names of env vars an adapter reads; no literal credentials here. */
  env: { sessionSecret: "AUTH_SESSION_SECRET" },
  /** Identity provider descriptors. */
  providers: [emailPassword()],
  session: {
    /**
     * HMAC signing secret. Insecure local placeholder only — set
     * AUTH_SESSION_SECRET (32+ random chars) for real deployments.
     */
    secret: env("AUTH_SESSION_SECRET", "dev-only-insecure-placeholder"),
    /** Lifetime in seconds (default 7 days). */
    maxAge: env("AUTH_SESSION_MAX_AGE", 604800),
    cookie: {
      name: env("AUTH_SESSION_COOKIE_NAME", "kwiva_session"),
      httpOnly: env("AUTH_SESSION_COOKIE_HTTP_ONLY", true),
      secure: env("AUTH_SESSION_COOKIE_SECURE", false),
      sameSite: "lax" as const,
      path: "/",
      domain: undefined,
    },
  },
  /** Enables POST /auth/register with the app's persistence hook. */
  register: {
    createUser: helpdeskCreateUser,
    minPasswordLength: env("AUTH_REGISTER_MIN_PASSWORD_LENGTH", 8),
  },
  /** Remember-me sessions (365 days default). */
  remember: {
    maxAge: env("AUTH_REMEMBER_MAX_AGE", 31536000),
    cookie: {
      name: env("AUTH_REMEMBER_COOKIE_NAME", "kwiva_remember"),
      httpOnly: true,
      secure: env("AUTH_REMEMBER_COOKIE_SECURE", false),
      sameSite: "lax" as const,
      path: "/",
      domain: undefined,
    },
  },
  /** Login lockout; AUTH_RATE_LIMIT_LOGIN_MAX / _WINDOW_MS override. */
  rateLimit: {
    login: {
      max: env("AUTH_RATE_LIMIT_LOGIN_MAX", 5),
      windowMs: env("AUTH_RATE_LIMIT_LOGIN_WINDOW_MS", 60000),
    },
  },
  /** false never trusts client-controlled proxy IP headers. */
  trustProxy: env("AUTH_TRUST_PROXY", false),
});
