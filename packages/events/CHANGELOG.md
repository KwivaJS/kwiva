# @kwiva/events

## 0.2.0

### Minor Changes

- 511f51f: R2a: add the process-wide `EventsConfig` module
  (`setEventsConfig`/`getEventsConfig`/`resetEventsConfig`) plus
  `validateEventsConfig` for `src/config/events.ts` (driver enum + prefix).
- 511f51f: R2b Wave 2: identity, deferred work, and event plumbing.

  `@kwiva/auth` adds signed single-use tokens, password reset, email
  verification, magic links, TOTP two-factor with recovery codes, API tokens,
  PKCE OAuth clients, and password confirmation. `@kwiva/core` adds the
  after-response scope (`afterResponse` / `runWithAfterResponse`) used by
  queued work. `@kwiva/http` opens that scope around every handler.
  `@kwiva/jobs` adds payload encryption (AES-256-GCM), `dispatchAfterResponse`,
  and a transactional outbox (`enqueueOutbox` / `drainOutbox`). `@kwiva/events`
  honors `queued` events/listeners with retries and adds `defineSubscriber`.
  `@kwiva/data` emits model lifecycle events through `onModelEvent`.

### Patch Changes

- 511f51f: R1: split the event definition, dispatch, and subscriber modules into domain
  folders. Public barrel unchanged.
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwiva/core@0.2.0

## 0.1.0

### Minor Changes

- c1148ef: Laravel-modelled events: defineListener units with auto-subscription, handle/failed/shouldHandle and queue metadata; emitUntil/emitIf/emitUnless dispatch control; Standard Schema payload validation; declarative broadcasting (broadcastOn/broadcastAs/broadcastWith/broadcastWhen) mapped by the @kwiva/http bridge; fakeEvents testing fakes with assertions.
- 868888c: Initial package implementation.

### Patch Changes

- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
  - @kwiva/core@0.1.1

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
  - @kwiva/core@0.1.0
