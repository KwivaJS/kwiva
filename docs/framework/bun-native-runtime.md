# Bun-native runtime

Kwiva is a Bun framework. Runtime code under `packages/*/src` uses Bun APIs
(`Bun.file`, `Bun.write`, `Bun.Glob`, Web Crypto) and the shared helpers exported
by `@kwivajs/core` from `src/bun-native.ts`:

- `bunNormalizePath`, `bunIsAbsolute`, `bunResolvePath`, `bunJoinPath`
- `bunDirname`, `bunRelativePath`, `bunFileUrl`
- `bunReadText`, `bunWriteText`, `bunExists`, `bunWalkFiles`, `bunRemoveFile`

Runtime packages do not import `node:fs`, `node:path`, `node:url`, or `node:os`.
Tests, build scripts, and archived material may still use Node builtins because
they are not shipped runtime surfaces.

## Documented exceptions

Two areas still reference Node builtins because Bun has no behavior-compatible
replacement:

| Exception                                                                                                                                                                                   | Builtin            | Reason                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Async local context (`packages/core/src/context/*-als.ts`, `packages/core/src/helpers/ambient.ts`, `packages/core/src/async/after-response.ts`, `packages/data/src/runtime/transaction.ts`) | `node:async_hooks` | `AsyncLocalStorage` has no Bun-native equivalent with identical context-propagation semantics. Replacing it would change request/tenant/auth/transaction behavior.                                                                       |
| Legacy password verification (`packages/auth/src/session/password.ts`)                                                                                                                      | `node:crypto`      | Existing `scrypt$...` hashes must remain verifiable. `Bun.password` supports bcrypt/argon2 only, and Web Crypto has no scrypt. New hashing should migrate to a Bun-native algorithm in a separate ADR with a hash-format migration plan. |
| Synchronous asset manifest read (`packages/storage/src/assets/assets.ts`)                                                                                                                   | `node:fs`          | `assetUrl()` is a synchronous public API and Bun has no synchronous file-read global. Converting it to async is a breaking API change.                                                                                                   |
| Synchronous PGlite directory creation (`packages/data/src/dialect/pglite.ts`)                                                                                                               | `node:fs`          | `openPglite()` is synchronous; `Bun.write` creates directories asynchronously and PGlite's `NodeFS` only creates the leaf directory.                                                                                                     |

## Synchronous Bun shims

Bun 1.4 has no synchronous file-read global and no `Bun.watch`. A few CLI
public APIs must stay synchronous (`readGeneration`, `bumpGeneration`,
`writeConstruct`). They use a short `Bun.spawnSync(["bun", "-e", …])` child
instead of Node filesystem imports. The dev supervisor polls `src` with
`Bun.Glob` and `Bun.file(...).stat()` every 250 ms.

Any `node:*` import in a runtime package outside the exception table is a bug.
Add it only with an ADR or an explicit compatibility rationale.
