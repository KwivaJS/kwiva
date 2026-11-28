---
"@kwiva/mail": minor
"@kwiva/mail-resend": minor
"@kwiva/mail-smtp": minor
---

Add the `MailTransportDefinition` contract and new sealed `@kwiva/mail-resend`
and `@kwiva/mail-smtp` provider packages. Select a transport with
`mail.transport` in `src/config/mail.ts`; each provider reads its credentials
from environment variables or Cloud secrets through internal installers. No
provider transport is an app-facing `defineX` factory.
