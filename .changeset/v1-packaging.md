---
"@kwiva/auth": patch
"@kwiva/auth-better-auth": patch
"@kwiva/cli": patch
"@kwiva/client": patch
"@kwiva/core": patch
"@kwiva/data": patch
"@kwiva/events": patch
"@kwiva/http": patch
"@kwiva/jobs": patch
"@kwiva/jobs-pg-boss": patch
"@kwiva/mail": patch
"@kwiva/mail-resend": patch
"@kwiva/mail-smtp": patch
"@kwiva/mcp": patch
"@kwiva/search": patch
"@kwiva/storage": patch
"@kwiva/store-redis": patch
"@kwiva/testing": patch
"@kwiva/ui": patch
---

Publish fix: every package's `files` includes `src` so the `bun` export
condition resolves from an installed tarball; `packages/cli/bin/kwiva` ships
with the CLI. `@kwiva/data` now declares PGLite as a runtime dependency (the
dialect imports it unconditionally). `bun run verify:pack` packs all workspace
packages, installs the CLI in a clean project, and runs `kwiva list`/`about`.
