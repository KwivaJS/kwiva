---
"@kwivajs/mail-resend": minor
"@kwivajs/mail": minor
---

Make the Resend transport config-selected instead of bootstrap-installed: importing `@kwivajs/mail-resend` registers the `"resend"` transport, and `mail.transport: "resend"` selects it. `MailTransportDefinition.create` now receives the applied `MailConfig`, so adapters read their env refs and default sender without an app-level installer. `installResendTransport` is removed; `ResendTransport` stays public for direct construction.
