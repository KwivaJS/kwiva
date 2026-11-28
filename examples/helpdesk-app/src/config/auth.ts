import { emailPassword } from "@kwiva/auth";
import { defineConfig } from "@kwiva/core";

import { helpdeskCreateUser } from "../app/auth";

// Session auth with email/password. `loadConfig` overrides `session.secret`
// from AUTH_SESSION_SECRET, so real credentials stay in the environment.
export default defineConfig({
  env: { sessionSecret: "AUTH_SESSION_SECRET" },
  providers: [emailPassword()],
  session: {
    // Insecure local placeholder only; set AUTH_SESSION_SECRET for real use.
    secret: "dev-only-insecure-placeholder",
    maxAge: 60 * 60 * 24 * 7,
  },
  register: { createUser: helpdeskCreateUser, minPasswordLength: 8 },
  rateLimit: {
    login: { max: 5, windowMs: 60_000 },
  },
});
