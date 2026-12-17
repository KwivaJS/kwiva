# Testing

> The testing architecture, and how it stops being the production boot seam.

## 1. The problem

`@kwivajs/testing` is the de facto boot orchestrator: the CLI's `serve`/`dev` import
`@kwivajs/testing/boot`. That makes a test package a production dependency and puts
the composition logic in the wrong place. It is also a 13-package dependency hub.

## 2. Target layout

```
@kwivajs/app (kernel)      owns boot orchestration
@kwivajs/testing           owns test harness only, depends on app + fakes
```

- `bootAppFromRoot` moves into the kernel.
- `@kwivajs/testing` provides `createTestApp`, `withApp`, fakes, assertions and
  resource-leak checks.
- The CLI depends on the kernel, not on testing.

## 3. Test levels

| Level        | Tool                              | What it proves                                       |
| ------------ | --------------------------------- | ---------------------------------------------------- |
| Unit         | `bun test` per package            | pure functions, parsers, compilers                   |
| Contract     | per package                       | public type shapes (type tests)                      |
| Integration  | `@kwivajs/testing` + PGlite       | HTTP + DB + auth + events in-process                 |
| Architecture | `test/functionality`              | seals, graph, budgets, folder rules, barrel snapshot |
| Type         | `tsc --noEmit` on `.type-test.ts` | inference and `@ts-expect-error` negatives           |
| Performance  | benchmark harness                 | budgets per layer                                    |
| Security     | targeted suites                   | spoofing, traversal, injection, authz parity         |
| E2E          | browser (Playwright)              | hydration, navigation, islands                       |

## 4. The harness

```ts
await withApp(
  { app: Root, replace: [{ token: Mailer, with: fakeMailer }] },
  async ({ app, http, client }) => {
    const res = await http.get("/posts/1");
    expect(res.status).toBe(200);
  }
);
```

- No port: `app.request()` / `server.handle()`.
- Real database on PGlite by default, truncation between tests.
- Overrides typed by token.
- Sequential per file by default; parallel files with isolated databases.
- `app.close()` asserted for zero leaked resources.

## 5. Fakes (first-party)

| Fake                                   | Package |
| -------------------------------------- | ------- |
| fake queue + dispatched-job assertions | jobs    |
| fake events + assertions               | events  |
| fake mail transport                    | mail    |
| memory storage + assertions            | storage |
| fake auth session                      | auth    |
| fake time                              | core    |
| memory cache/KV                        | core    |

## 6. Gates

Keep the existing architectural gates (seals, graph, barrel snapshot, size
budgets, folder conventions) and add:

- Type-inference gate (positive + negative type tests).
- Coverage floor per package (start at measured baseline, never decrease).
- No global-state gate: `app.close()` leaves zero open resources.
- HTTP/WS parity gate: the same route tested through both transports enforces the
  same auth/validation.
- Public declaration gate: no engine types in `.d.ts`.

## 7. CI pipeline

```
bun run typecheck
bun run lint
bun test                       (unit, per package)
bun test test/functionality     (gates)
node scripts/ci-validate.ts     (examples + build)
tsc type-tests
coverage report
```

Performance runs nightly or on demand (environment-sensitive).

## 8. Rules

- No test may mutate the repository (panel page generation during boot is a defect).
- No test depends on another test's global state.
- Tests use the public API, not internals, except in the package that owns the internals.
- A bug fix ships with a regression test.

## 9. Open questions

- **Q-T1.** Coverage threshold policy: per package or repo-wide? (Per package, ratcheted.)
- **Q-T2.** Playwright in CI or locally only? (Local first; CI when stable.)
