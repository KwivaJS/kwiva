---
"@kwiva/core": minor
"@kwiva/mail": minor
"@kwiva/testing": minor
"@kwiva/ui": patch
---

Wave 2 of the architecture redesign: shared background-work contracts in core
(`RetryPolicy`, `OutboundMessage`, `retryDelay`), a mail transport registry that
makes `MailConfig.transport` select providers at boot, config-driven transport
installation in the shared boot seam, and route-envelope builders extracted so
the route renderer stays within the size budget.
