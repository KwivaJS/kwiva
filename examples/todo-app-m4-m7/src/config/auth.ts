import { emailPassword, type AuthConfig } from "@kwivajs/auth";
import { defineConfig, env } from "@kwivajs/core";

// Auth section (`src/config/auth.ts`, ADR-0013), validated by
// `validateAuthConfig`. Better Auth is the sole engine; app code only sees
// `@kwivajs/auth`. Secrets are referenced by env var name, never stored here.
export default defineConfig<AuthConfig>({
  appName: "todo-app-m4-m7",
  env: { secret: "BETTER_AUTH_SECRET" },
  providers: [emailPassword({ minPasswordLength: 8 })],
  session: {
    expiresIn: env("AUTH_SESSION_MAX_AGE", 60 * 60 * 24 * 7),
    cookie: {
      name: env("AUTH_SESSION_COOKIE_NAME", "kwiva_session"),
      httpOnly: true,
      secure: env("AUTH_SESSION_COOKIE_SECURE", false),
      sameSite: "lax",
      path: "/",
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 5,
  },
  trustedOrigins: ["http://localhost:3000"],
});
