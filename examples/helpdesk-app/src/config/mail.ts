import { defineConfig, env } from "@kwivajs/core";

// Importing the adapter registers the "resend" transport; config selects it.
// The memory transport is the hermetic default, so dev, CI and tests need no
// credentials. Set RESEND_API_KEY (and optionally MAIL_TRANSPORT) to opt in.
import "@kwivajs/mail-resend";

// `mail` — owned by @kwivajs/mail (MailConfig). No credential values live in
// this file: `env` holds the ENV VAR NAMES the adapters read. MAIL_* overrides
// apply on top.
export default defineConfig({
  /** memory | console | resend | a registered provider name. */
  transport: env(
    "MAIL_TRANSPORT",
    process.env["RESEND_API_KEY"] ? "resend" : "memory"
  ),
  /** Default From address when a mailable omits one. */
  from: env("MAIL_FROM", "helpdesk@example.com"),
  /** Env var names read by provider adapters (values stay in the environment). */
  env: {
    host: "MAIL_HOST",
    port: "MAIL_PORT",
    username: "MAIL_USERNAME",
    password: "MAIL_PASSWORD",
    apiKey: "RESEND_API_KEY",
  },
});
