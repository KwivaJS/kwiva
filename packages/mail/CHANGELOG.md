# @kwivajs/mail

## 1.0.0

### Major Changes

- 170b6d2: Coordinated 1.0.0 release of the framework packages. The public contract is
  the frozen 23-factory surface, the additive model IR, the DI/API standards in
  ADR-0138/0139, the runnable scaffold and the documented migration path from
  0.x. Optional adapters stay at 0.x until a maturity review.

### Minor Changes

- 0070b41: Wave 2 of the architecture redesign: shared background-work contracts in core
  (`RetryPolicy`, `OutboundMessage`, `retryDelay`), a mail transport registry that
  makes `MailConfig.transport` select providers at boot, config-driven transport
  installation in the shared boot seam, and route-envelope builders extracted so
  the route renderer stays within the size budget.
- e4210f4: Add the `MailTransportDefinition` contract, the sealed `@kwivajs/mail-resend`
  provider package and the in-package SMTP transport. Select a transport with
  `mail.transport` in `src/config/mail.ts`; each transport reads its credentials
  from environment variables or Cloud secrets through internal installers. No
  provider transport is an app-facing `defineX` factory.

### Patch Changes

- 911ae72: Wave 4 of the architecture redesign: a first-class event bus with middleware
  and pluggable drivers; one client route codec and form writes through the
  mutation invalidation path; MCP tool providers, duplicate-name rejection and a
  mountable controller; storage value objects with opt-in recording, explicit
  tenant scoping and disposal; boot-built `AuthRuntime` and `JobRuntime`;
  `defineCommand` moved into core; and uniform provider installers for Better
  Auth, pg-boss, Resend and SMTP.
- 6badfb6: Move framework runtime packages to Bun-native filesystem, path, and crypto
  apis. Add shared Bun path/file helpers to `@kwivajs/core`; replace Node builtins
  in runtime code with `Bun.file`, `Bun.write`, `Bun.Glob`, Web Crypto, and
  `Bun.CryptoHasher`. Public behavior and serialized formats are unchanged.
  Documented exceptions remain for `AsyncLocalStorage`, legacy `scrypt$` hashes,
  and a small set of synchronous APIs that Bun cannot serve without changing
  public signatures.
- Update all runtime and toolchain package pins to their latest versions.
  `@elysia/eden` moves to `2.0.0-rc.2` to match the Elysia 2 RC server line;
  the Elysia and OpenAPI RC pins remain ahead of their 1.x `latest` tags.
  Transitive `cross-spawn` and `ws` were explicitly upgraded to clear all
  reported advisories. TypeScript stays on 6.0.3: v7 removes the compiler
  API used by Kwiva's functionality gates.
- db3c281: Publish fix: every package's `files` includes `src` so the `bun` export
  condition resolves from an installed tarball; `packages/cli/bin/kwiva` ships
  with the CLI. `@kwivajs/data` now declares PGLite as a runtime dependency (the
  dialect imports it unconditionally). `bun run verify:pack` packs all workspace
  packages, installs the CLI in a clean project, and runs `kwiva list`/`about`.
- Updated dependencies
- Updated dependencies [6badfb6]
- Updated dependencies [0070b41]
- Updated dependencies [76fa9eb]
- Updated dependencies [911ae72]
- Updated dependencies [7279845]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [aeec933]
- Updated dependencies [ca040b2]
- Updated dependencies [e54653a]
- Updated dependencies [66db855]
- Updated dependencies [66db855]
- Updated dependencies [b13a0cb]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [86c427a]
- Updated dependencies [170b6d2]
- Updated dependencies [4443d2e]
  - @kwivajs/core@1.0.0

## 0.2.0

### Minor Changes

- 511f51f: R2a: add `validateMailConfig` so `src/config/mail.ts` is validated at boot
  (transport enum + non-empty default sender) before `setMailConfig`.

### Patch Changes

- 511f51f: R1: split the mail, templates, and transports modules into domain folders;
  `escapeHtml` now re-exports the shared `@kwivajs/core` helper. Public barrel
  unchanged.
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwivajs/core@0.2.0

## 0.1.0

### Minor Changes

- c1148ef: Laravel-modelled mailables: envelope (from/cc/bcc/replyTo with named addresses, tags, metadata, MailConfig.from default sender); html/text alternatives and markdown rendering with string mail components; Attachment.fromPath/fromData; queue/later background intent (in-process until M6).
- 868888c: Initial package implementation.

### Patch Changes

- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
  - @kwivajs/core@0.1.1

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
  - @kwivajs/core@0.1.0
