---
"@kwiva/auth": minor
"@kwiva/auth-better-auth": patch
"@kwiva/client": minor
"@kwiva/core": minor
"@kwiva/events": minor
"@kwiva/jobs": minor
"@kwiva/jobs-pg-boss": patch
"@kwiva/mail-resend": patch
"@kwiva/mail-smtp": patch
"@kwiva/mcp": minor
"@kwiva/storage": minor
---

Wave 4 of the architecture redesign: a first-class event bus with middleware
and pluggable drivers; one client route codec and form writes through the
mutation invalidation path; MCP tool providers, duplicate-name rejection and a
mountable controller; storage value objects with opt-in recording, explicit
tenant scoping and disposal; boot-built `AuthRuntime` and `JobRuntime`;
`defineCommand` moved into core; and uniform provider installers for Better
Auth, pg-boss, Resend and SMTP.
