# @kwiva/testing

## 0.1.0

### Minor Changes

- 511f51f: Introduce `@kwiva/testing`: `withApp` boots the real app in-process with a
  fresh-PGLite-per-test lifecycle (opt out with `db: false`),
  `createTestClient` configures the one client singleton over an in-process
  transport, and `@kwiva/testing/boot`'s `bootAppFromRoot` is the shared boot
  seam (ADR-0024). Re-exports data's `defineFactory`/test helpers and the
  jobs/events fakes. No new engine dependencies.

### Patch Changes

- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwiva/data@0.2.0
  - @kwiva/core@0.2.0
  - @kwiva/http@0.2.0
  - @kwiva/auth@0.2.0
  - @kwiva/client@0.2.0
  - @kwiva/events@0.2.0
  - @kwiva/jobs@0.2.0
  - @kwiva/mail@0.2.0
  - @kwiva/ui@0.2.0
