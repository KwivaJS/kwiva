# 16 — Security and reliability review

**Spec baseline:** [`docs/framework/11-server.md`](../../docs/framework/11-server.md),
[`AGENTS.md` hard rules](../../AGENTS.md),
[`docs/engineering-coding-standard.md`](../../docs/engineering-coding-standard.md)

## What is in place

| Area                        | Implementation                                                              | Evidence                                                                  |
| --------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Error contract              | `KwivaError` codes + `toErrorResponse` + request-id propagation             | `core/src/errors/`, `http/pipeline/error-map.ts`, `server/mount.ts:26-46` |
| Validation                  | Standard Schema validation with `VALIDATION` error + field map              | `pipeline/input.ts:79-101`                                                |
| Authorization               | Policies/gates/abilities; `permission` route option; `FORBIDDEN` mapping    | `auth/src/policy/`, `before-handle.ts:94-102`                             |
| Sessions                    | Signed cookie sessions, rotation, remember cookies, scrypt password hashing | `auth/src/session/` (R1.4 domains)                                        |
| CSRF / CORS / rate limiting | Built-in middleware                                                         | `http/src/middleware/{csrf,cors,rate-limit}.ts`                           |
| Secrets in config           | Config stores env var **names**, not credentials                            | coding standard rule 6; `src/config/*.ts`                                 |
| Engine seals                | No engine import outside owning package                                     | `engine-imports.test.ts`                                                  |
| Node built-in restriction   | `node:(fs                                                                   | path                                                                      | url | os  | crypto)` forbidden except 11 files | `bun-native.test.ts:14-29` |
| `key:generate`              | 32 random bytes into `.env` with mode 0600                                  | `cli/commands/builtins.ts:128`                                            |
| Graceful error staging      | CORS/rate-limit headers preserved on error paths                            | `server/mount.ts:43-45`                                                   |

## Reliability gaps

### R-04 — no coordinated shutdown (P0)

`drainWaitUntil` exists (`pipeline/context.ts:344-351`) but has **no runtime
caller** (only export/snapshot). `kernel.dispose()` runs injected disposers in
reverse order (`kernel.ts:102-106`), and `AppServer.stop()` calls
`elysia.stop()` (`server.ts:51-56`), but no single coordinator drains
waitUntil jobs, queued listeners, outbox records, database pools, MCP stdio
channels and file handles in a defined order. In production this means lost
background work and potentially unclosed connections on SIGTERM.

Full record: [19-v1-feature-recommendations.md](19-v1-feature-recommendations.md).

### R-03 — ambient database (P0)

Module-level `ambient` in `dialect/kysely.ts:83-114` is process-global state;
multi-app tests or multi-tenant hosts can cross-contaminate. See
[15-orm-and-database.md](15-orm-and-database.md).

### Engine currency (P0)

`elysia@2.0.0-beta.30` is a beta engine at the core of the HTTP stack
(`http/package.json:37`). A stable v1 should not depend on a beta pin without an
explicit risk acceptance. R-01.

### CI integrity (P0)

- `bun run ci` has no lint stage (`scripts/ci-validate.ts:7-15`) despite lint
  scripts in every package.
- Examples are workspaces but are skipped by the workspace loop
  (`scripts/workspace.ts:14-28`) and CI.
- Ratchet gates auto-regenerate baselines when deleted
  (`barrel-surface.test.ts:168-172`, `size-budget.test.ts:116-150`,
  `folder-convention.test.ts:63-73`) — a deleted baseline silently disables
  the gate.

R-05.

### Security review items for v1 (P1)

1. **Proxy trust:** `clientIpOf` trusts `x-forwarded-for` unconditionally
   (`pipeline/context.ts:337-342`); rate limiting can be bypassed unless the
   deployment explicitly trusts proxies. Document and/or add a trusted-proxy
   setting.
2. **Cookie flags:** session cookie code handles signing/rotation
   (`auth/src/session/cookies.ts`); verify `HttpOnly`, `Secure`, `SameSite`
   defaults in production config before v1.
3. **Malformed JSON body:** `resolveBody` silently degrades to `undefined`
   (`input.ts:103-116`) instead of a 400 — fail-closed behavior is preferable
   for API inputs.
4. **Multi-value headers:** `applyHeaders` uses `Headers.set`, so multiple
   `Set-Cookie` values overwrite (`context.ts:77-87`).
5. **Published CLI binary:** an install that resolves to a broken `kwiva` is a
   supply/trust problem as much as a DX one (R-02).

## Security posture summary

Kwiva's architecture is not insecure: it has a consistent error contract,
engine seals, explicit validation, and no ad-hoc engine imports. The v1 gaps are
**operational reliability** (shutdown, ambient state, release packaging, CI
integrity) and **deployment documentation** (proxy trust, cookie flags), not a
redesign of the security model.

## Minimum credible production-readiness standard

1. `bun run ci` green on a clean commit, including lint and examples.
2. Demonstrated graceful shutdown draining pending work.
3. Two apps with different databases can boot in one process.
4. Published CLI binary verified from a packed tarball, not the repo.
5. Security defaults documented: proxy trust, cookies, rate limits, secrets.
6. Stable engine versions (no beta pin) or explicit signed risk acceptance.

Cross-references: [04-repository-audit.md](04-repository-audit.md),
[17-cli-and-tooling.md](17-cli-and-tooling.md),
[22-v1-readiness-scorecard.md](22-v1-readiness-scorecard.md).
