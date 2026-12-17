import { emailPassword, type AuthConfig } from "@kwivajs/auth";
import { defineConfig, env } from "@kwivajs/core";

// `auth` — owned by @kwivajs/auth. Login methods live in `providers`; `env` holds
// ENV VAR NAMES for secrets (checkEnvRefs enforces UPPER_SNAKE, never literals).
export default defineConfig<AuthConfig>({
  appName: "helpdesk-app",
  env: { secret: "AUTH_SESSION_SECRET" },
  providers: [
    emailPassword({
      minPasswordLength: env("AUTH_REGISTER_MIN_PASSWORD_LENGTH", 8),
    }),
  ],
  session: {
    expiresIn: env("AUTH_SESSION_MAX_AGE", 604800),
    cookie: {
      name: env("AUTH_SESSION_COOKIE_NAME", "kwiva_session"),
      httpOnly: true,
      secure: env("AUTH_SESSION_COOKIE_SECURE", false),
      sameSite: "lax",
      path: "/",
    },
  },
  trustedOrigins: ["http://localhost:3000"],
  advanced: {
    // The app's relational tables use uuid keys; make the engine agree.
    database: { generateId: "uuid" },
  },
});
