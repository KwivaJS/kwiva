# 20 — Breaking API decisions before v1

**Spec baseline:** [`docs/r1-r2-r3.md` §11 versioning](../../docs/r1-r2-r3.md),
[`ADR-0009`](../../docs/framework/adr/ADR-0009-definex-surface-covenant.md)

Version 1.0 is the moment to correct public API mistakes. The table below lists
only changes that are genuinely breaking; most recommendations in
[19](19-v1-feature-recommendations.md) are additive.

| #   | Current API                                                                         | Problem                               | Proposed API                                                             | Reason                | Developer impact                                         | Migration                     | Necessary before v1?                              |
| --- | ----------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------ | --------------------- | -------------------------------------------------------- | ----------------------------- | ------------------------------------------------- |
| B-1 | `ctx.query: Record<string,string>` while schema-parsed query may be `unknown`/array | Silent type/runtime mismatch          | `Record<string, string \| string[]>` or normalized single-value contract | Type safety           | Strict consumers see widened type                        | Type-only; doc note           | Yes (P1)                                          |
| B-2 | `AppDefinition` unit fields are empty interfaces                                    | Any object accepted                   | Structural unit shapes (via structural types in core)                    | Compile-time feedback | Custom opaque units may fail to typecheck                | Add fields to custom units    | Yes (P1)                                          |
| B-3 | `configureDatabase()` writes process-global DB                                      | Multi-app isolation impossible        | `AppContext.database` + `loadDatabase()`-style seam; shim retained       | Correctness           | Apps using global config keep working during deprecation | Deprecation period inside 0.x | Yes (P0)                                          |
| B-4 | `bin/kwiva` imports `src/`                                                          | Published package is broken           | bin imports `dist/`                                                      | Release integrity     | None if installed from source; fixes installs            | None                          | Yes (P0)                                          |
| B-5 | `defineConfig` is a config passthrough named `defineX`                              | Contradicts coding standard rule 6    | `configureConfig` (or documented exception)                              | Naming consistency    | Every app using `defineConfig` changes                   | Simple rename                 | **No** — document exception for v1; post-v1 minor |
| B-6 | Elysia 2.0.0-beta.30 pin                                                            | Beta dependency                       | Stable 2.x                                                               | Stability             | Possible internal route behavior change                  | Framework upgrade only        | Yes (P0)                                          |
| B-7 | Derived route ids `Controller.verbN`                                                | Collisions with many same-verb routes | Stable names from path (`Controller.getPing`) or require `name`          | DX                    | Generated route ids change; codegen output changes       | Regenerate route tree         | No (P2)                                           |
| B-8 | `applyHeaders` uses `Headers.set`                                                   | Multi-value `Set-Cookie` lost         | Append semantics                                                         | Correctness           | Apps relying on overwrite change                         | Doc + minor release           | No (P2)                                           |
| B-9 | Invalid JSON body → `undefined`                                                     | Fail-open input                       | VALIDATION error                                                         | Security              | API clients sending bad JSON now get 400                 | Doc note                      | No (P2)                                           |

## Changes explicitly _not_ recommended

- **No rename wave for `defineX`.** The 23-factory surface is a documented
  covenant enforced by a gate. Renaming for aesthetic consistency would break
  every app and every generator template for no functional gain.
- **No class-based controller mandate.** Functional handlers stay first-class.
- **No module/decorator system.** Would be the largest possible breaking change
  with no v1 requirement.
- **No model IR shape change.** Frozen additive-only per AGENTS.md; any change
  requires an ADR amendment.

## Versioning policy reminder

Independent semver per package; 0.x breaking changes ship as `minor`
(`docs/r1-r2-r3.md:596-603`). The one 0.2.0 cycle already carried R1+R2a+R2b;
v1 should be a deliberate major jump after breaking items B-1..B-4/B-6 are
applied, with changesets staged per package.

## v1 version decision (ratified 2026-12-07)

The v1 release is a **coordinated 1.0.0** for the framework packages that form
the documented surface (`@kwivajs/core`, `@kwivajs/http`, `@kwivajs/data`,
`@kwivajs/auth`, `@kwivajs/client`, `@kwivajs/events`, `@kwivajs/jobs`, `@kwivajs/mail`,
`@kwivajs/mcp`, `@kwivajs/search`, `@kwivajs/storage`, `@kwivajs/ui`, `@kwivajs/testing`,
`@kwivajs/cli`). Independent semver is preserved: each package is published and
versioned on its own, but the 1.0.0 cut is intentional and simultaneous so the
docset, the 23-factory surface and the generated API reference describe one
contract.

- B-1 and B-2 are applied as type-level changes in 1.0.0; the migration note
  lives in [`docs/framework/migration-guide.md`](../../docs/framework/migration-guide.md).
- B-3 is applied with the deprecated `configureDatabase()` shim retained, so
  0.x apps keep booting through the deprecation window.
- B-4 is fixed by shipping `src` in every package and verifying packed installs.
- B-6 could not be applied: no stable Elysia 2 exists, and rc.6/rc.7 break
  WebSocket upgrades on Bun 1.4. The beta pin is accepted by ADR-0136 and
  revisited at the next Elysia stable, not as a v1 blocker.
- B-5, B-7, B-8 and B-9 stay post-v1 minors; they are not required for the
  public contract and appear in [21](21-deferred-features.md).

Adapter packages still at 0.0.1 (`@kwivajs/auth`,
`@kwivajs/jobs-pg-boss`, `@kwivajs/mail-resend`, `@kwivajs/mail-smtp`,
`@kwivajs/store-redis`, `@kwivajs/workflows`) are **not** promoted by this decision.
They ship as optional 0.x adapters and enter 1.x only after a maturity review.
Bump policy for 0.x remains: breaking changes are `minor`, additive changes are
`patch`; after 1.0.0, conventional semver applies. The staged changesets
(`v1-packaging.md`, `v1-phase1.md`, `v1-phase2.md`, `v1-phase3.md`) record the
pre-1.0 work; the release commit adds the 1.0.0 bumps through changesets.

Cross-references: [07-public-api-audit.md](07-public-api-audit.md),
[21-deferred-features.md](21-deferred-features.md),
[24-implementation-roadmap.md](24-implementation-roadmap.md).
