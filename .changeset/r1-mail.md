---
"@kwiva/mail": patch
---

R1: split the mail, templates, and transports modules into domain folders;
`escapeHtml` now re-exports the shared `@kwiva/core` helper. Public barrel
unchanged.
