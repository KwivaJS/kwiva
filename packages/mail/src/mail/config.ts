// Mail config — the process-wide `MailConfig` (default sender, transport).

/**
 * Future `src/config/mail.ts` section type (ADR-0013). Not wired into
 * `loadConfig` in M7 — transport selection from config ships later.
 * SMTP/SendGrid/Resend are documented future transports (interface only).
 */
export interface MailConfig {
  /** Built-in name or a name registered via `registerMailTransport`. */
  transport?: string;
  from?: string;
}

let mailConfig: MailConfig | undefined;

/** Set the process-wide mail config (`from` is the default sender). */
export function setMailConfig(config: MailConfig): void {
  mailConfig = config;
}

/** The process-wide mail config, if set. */
export function getMailConfig(): MailConfig | undefined {
  return mailConfig;
}

/** Clear the process-wide mail config (test isolation). */
export function resetMailConfig(): void {
  mailConfig = undefined;
}
