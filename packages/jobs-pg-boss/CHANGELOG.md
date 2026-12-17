# @kwivajs/jobs-pg-boss

## 0.1.0

### Minor Changes

- 7279845: Wave 6 of the architecture redesign: an additive `DurableQueueEngine` contract
  implemented by pg-boss with real lease/retry/fail and awaited persistence;
  federated search moved into `@kwivajs/data` with typed hits, weights and cursor
  pagination; one `PageSnapshot`
  contract, one `composeTree` and shared head semantics across server and client
  rendering; plus workspace-protocol internal dependencies and removal of the
  parked `.moon/` toolchain.
- e54653a: Add the `helpdesk-app` reference example and the additive framework seams it
  needs: `openAPI`, `enforceAutoRestPermissions` and `pageMiddleware` options on
  `bootAppFromRoot`; identity-based deduplication during discovery and a service
  factory filter; `getPglite()` for sharing the embedded database; the
  `createEventBus` barrel export; and pg-boss's native PGLite adapter with an
  async queue disposer.
- e4210f4: Add the opt-in `@kwivajs/jobs-pg-boss` durable queue engine. It mirrors pg-boss
  jobs into a synchronous `QueueEngine`, persists enqueue/ack/fail in the
  background, and can hydrate locked jobs back through a stable job registry.

### Patch Changes

- 911ae72: Wave 4 of the architecture redesign: a first-class event bus with middleware
  and pluggable drivers; one client route codec and form writes through the
  mutation invalidation path; MCP tool providers, duplicate-name rejection and a
  mountable controller; storage value objects with opt-in recording, explicit
  tenant scoping and disposal; boot-built `AuthRuntime` and `JobRuntime`;
  `defineCommand` moved into core; and uniform provider installers for Better
  Auth, pg-boss, Resend and SMTP.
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
- Updated dependencies [911ae72]
- Updated dependencies [7279845]
- Updated dependencies [6badfb6]
- Updated dependencies [e4210f4]
- Updated dependencies
- Updated dependencies [db3c281]
- Updated dependencies [170b6d2]
  - @kwivajs/jobs@1.0.0
