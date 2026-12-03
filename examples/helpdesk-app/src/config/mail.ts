import { defineConfig, env } from "@kwiva/core";

// `mail` — owned by @kwiva/mail (MailConfig). Memory transport is hermetic;
// set MAIL_TRANSPORT=smtp (with the env vars named below) to opt into a real
// provider. No credential values live in this file. MAIL_* overrides apply.
const E = env();

export default defineConfig({
  /** memory | console | a registered provider name. */
  transport: E.MAIL_TRANSPORT || "memory",
  /** Default From address when a mailable omits one. */
  from: E.MAIL_FROM || "helpdesk@example.com",
  /** Env var names read by provider adapters (values stay in the environment). */
  env: {
    host: "MAIL_HOST",
    port: "MAIL_PORT",
    username: "MAIL_USERNAME",
    password: "MAIL_PASSWORD",
    apiKey: "MAIL_API_KEY",
  },
});
