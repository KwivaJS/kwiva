# @kwiva/auth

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
