---
"@kwiva/core": minor
"@kwiva/auth": patch
"@kwiva/cli": patch
"@kwiva/data": patch
"@kwiva/jobs": patch
"@kwiva/mail-smtp": patch
"@kwiva/storage": patch
"@kwiva/testing": patch
"@kwiva/ui": patch
---

Move framework runtime packages to Bun-native filesystem, path, and crypto
apis. Add shared Bun path/file helpers to `@kwiva/core`; replace Node builtins
in runtime code with `Bun.file`, `Bun.write`, `Bun.Glob`, Web Crypto, and
`Bun.CryptoHasher`. Public behavior and serialized formats are unchanged.
Documented exceptions remain for `AsyncLocalStorage`, legacy `scrypt$` hashes,
and a small set of synchronous APIs that Bun cannot serve without changing
public signatures.
