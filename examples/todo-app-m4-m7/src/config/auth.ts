import { defineConfig } from "@kwiva/core";
import { emailPassword, magicLink, oauth } from "@kwiva/auth";

import { createUser } from "../app/auth/users";

// Auth section (`src/config/auth.ts`, ADR-0013): providers + session
// mechanics, validated by `loadConfig` via `validateAuthConfig`.
//
// Providers are descriptors: `emailPassword()` enables password identity
// (the app supplies `users`/`resolveUser` hooks at boot — the data-model
// adapter lands in M8), `magicLink()` and `oauth("github")` are recorded
// only (their flows are deferred to M8). The dev secret is intentionally
// obvious: real apps read it from the environment.
export default defineConfig({
  providers: [emailPassword(), magicLink(), oauth("github")],
  session: {
    // Dev-only. Use a 32+ char random value from the environment in production.
    secret: "todo-app-m4-m7-dev-only-secret-please-replace",
    maxAge: 60 * 60 * 24 * 7,
  },
  register: {
    // `createUser` is the persistence seam: `POST /auth/register` calls it
    // with the email and an already-hashed password. It lives in the section
    // (not in boot options) so `validateAuthConfig` proves the seam exists
    // before the server starts.
    createUser,
    // Minimum accepted password length for `POST /auth/register`.
    minPasswordLength: 8,
  },
  rateLimit: {
    login: { max: 5, windowMs: 60_000 },
  },
});
