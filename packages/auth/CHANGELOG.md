# @kwiva/auth

## 0.2.0

### Minor Changes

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

- 511f51f: R1: reorganize the flat source into domain folders (`config/`, `session/`,
  `middleware/`, `login/`, `policy/`, `gate/`, `controller/`, `client/`) and
  remove the unused `@kwiva/data` dependency. Public barrel unchanged.
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwiva/core@0.2.0
  - @kwiva/http@0.2.0

## 0.1.0

### Minor Changes

- a76d6ec: Gates, ambient authorization, login flows, session rotation, rate limiting.
- 711ad16: Authentication, sessions, policies, and useSession hook.

### Patch Changes

- 746a1ea: Clear the login rate-limit window after a successful credential check
  (Laravel's `RateLimiter::clear`), so repeated successful logins from the same
  IP + email can no longer exhaust the attempt budget and lock an account out.
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [6404c55]
- Updated dependencies [6404c55]
- Updated dependencies [df47fd6]
- Updated dependencies [df47fd6]
- Updated dependencies [df47fd6]
- Updated dependencies [636e9be]
- Updated dependencies [939f7da]
- Updated dependencies [df47fd6]
  - @kwiva/core@0.1.1
  - @kwiva/data@0.1.1
  - @kwiva/http@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
- Updated dependencies [5c60662]
  - @kwiva/core@0.1.0
  - @kwiva/data@0.1.0
  - @kwiva/http@0.0.1
