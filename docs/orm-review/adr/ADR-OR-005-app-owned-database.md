# ADR-OR-005 — App-owned database handle

## Context

`dialect/kysely.ts` keeps a module-level ambient Kysely and config;
`dialect/pglite.ts` keeps a module-level PGlite. `configureDatabase` overwrites
without closing. The repository's own v1-readiness review already flagged this
as R-03. `AppContext.database` exists as a structural seam but is optional.

## Problem

Who owns the database connection lifecycle?

## Requirements

- Multi-app safety in one process (tests, hosts).
- Explicit shutdown.
- No leaked instances.
- Keep `@kwivajs/core` dependency-free.
- Preserve a convenient default for CLI/seed scripts.

## Alternatives

1. **Process ambient singleton (current).** Convenient, unsafe.
2. **App-owned `Database` handle on `AppContext`.** Explicit, safe.
3. **Dependency injection into every model call.** Too invasive for the model API.

## Decision

Adopt alternative 2:

- `createDatabase(config)` returns a `Database` handle owning Kysely,
  config and `close()`.
- `bootAppFromRoot` installs it on `AppContext.database`.
- `getDb()`/`getKysely()` resolve the current app context first.
- Keep `configureDatabase()` only as a deprecated single-app shim, or remove it
  after CLI/seed scripts migrate.
- Remove `getPglite()`; `jobs-pg-boss` receives the PGlite instance from the
  handle.

## Rationale

The ALS context already exists for tenant/session data; adding the database is
consistent with the framework's isolation model and keeps core dependency-free
through a structural type.

## Trade-offs

- Boot and test code must wire and close the handle.
- Scripts outside an app need the shim or an explicit handle.

## Consequences

- Two apps with different databases can boot in one process.
- No ambient leakage; `closeDatabase` becomes `database.close()`.
- `probeCapabilities` receives the real driver kind.

## Migration implications

Internal: `configureDatabase` call sites migrate to the handle. Public:
deprecated shim for one release, documented.
