import { defineConfig } from "@kwiva/core";

// `mail` — owned by @kwiva/mail (MailConfig).
//
// Memory transport is hermetic (tests capture sent messages). Set MAIL_DRIVER
// or MAIL_TRANSPORT=smtp (with the env vars named below) to opt into a real
// provider; provider packages register their transport at boot. No credential
// values live in this file.
export default defineConfig({
  /** Built-in "memory"/"console" or a registered provider name. */
  transport: "memory",
  /** Default From address used when a mailable omits one. */
  from: "helpdesk@example.com",
  /** Env var names read by provider adapters (values stay in the environment). */
  env: {
    host: "MAIL_HOST",
    port: "MAIL_PORT",
    username: "MAIL_USERNAME",
    password: "MAIL_PASSWORD",
    apiKey: "MAIL_API_KEY",
  },
});
