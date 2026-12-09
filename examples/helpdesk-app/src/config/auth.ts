import { emailPassword } from "@kwiva/auth";
import { defineConfig, env } from "@kwiva/core";

// `auth` — owned by @kwiva/auth (AuthConfig). `env` holds ENV VAR NAMES for
// secrets (checkEnvRefs enforces UPPER_SNAKE, never literal secrets).
export default defineConfig({
  appName: "helpdesk-app",
  driver: "better-auth",
  basePath: "/api/auth",
  env: { secret: "AUTH_SESSION_SECRET" },
  providers: [emailPassword()],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: env("AUTH_REGISTER_MIN_PASSWORD_LENGTH", 8),
  },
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
});
