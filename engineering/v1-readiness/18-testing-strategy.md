# 18 — Testing and quality architecture

**Spec baseline:** [`packages/testing/src/index.ts`](../../packages/testing/src/index.ts),
[`test/functionality/`](../../test/functionality/),
[`docs/framework/08-use-cases.md`](../../docs/framework/08-use-cases.md)

## What exists

`@kwivajs/testing@0.1.0` exports (`src/index.ts:9-38`):

- `withApp` — boots an app in-process with a typed client, no listening socket
  (`harness/with-app.ts:29-139`). Teardown resets client, query client, auth
  registry, WS channels/hub, DB and server. Nested `withApp` throws (`:69,90-94`).
- `createTestClient` — configures the `@kwivajs/client` singleton with
  `instance: server`, using generated route-tree paths when no explicit map is
  given (`harness/create-test-client.ts:26-53`).
- `bootAppFromRoot` — the shared boot seam (also used by `kwiva dev`), returns
  `{server, registry, config, manifest, models, appUnits, kernel}` and never
  listens (`boot/boot-app-root.ts:188-258`).
- Re-exports `defineFactory`, `setupTestDb`/`teardownTestDb`/`truncateAll`
  (`@kwivajs/data/testing`), `fakeQueue` (`@kwivajs/jobs`) and nine event
  fakes/assertions.

Unit tests are co-located by domain (coding standard rule 11); integration and
type tests live under `src/tests/`. Functionality gates cover engine seals,
graph, barrel surface, defineX surface, size budgets, folder convention,
bun-native imports, bundle splitting, codegen manifest, router matcher and SSR
route pipeline.

## Gaps for v1

| Gap                                 | Evidence                                                                     | Impact                                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| No HTTP verb helpers                | `WithAppContext` exposes `handler` + typed client only (`with-app.ts:29-43`) | Verb-level tests require constructing `Request` objects                                             |
| Nested `withApp` throws             | `with-app.ts:69,90-94`                                                       | Cannot compose fixtures that need two contexts                                                      |
| DB isolation delegated              | `withApp` sets `configureDb: false`; `setupTestDb` owns PGLite               | Correct, but undocumented single-home rule; two apps with different DBs currently impossible (R-03) |
| No snapshot utility                 | no `toMatchSnapshot` wrapper in testing package                              | Snapshot tests use Bun's native API ad hoc                                                          |
| Generated tests are tautologies     | `cli/make/run.ts:92-96`                                                      | New developers learn the wrong testing habit                                                        |
| Examples excluded from CI           | `scripts/workspace.ts:14-28`                                                 | Reference apps can rot                                                                              |
| Ratchets self-heal                  | baseline auto-write in three gates                                           | Quality bar can silently drop                                                                       |
| No lifecycle test seam for shutdown | `drainWaitUntil` uncalled; disposers only in kernel                          | Cannot assert graceful shutdown (R-04)                                                              |

## Recommendation R-11 — first-class testing utilities (P1)

Add to `@kwivajs/testing`:

1. `http.get/post/put/patch/delete(path, init)` helpers built on the existing
   `handler`, returning the raw `Response` plus a `json()`/`text()` convenience
   without opening a port.
2. A documented `withApp` composition pattern: prefer one context per test;
   allow nesting only with an explicit `{ isolated: true }` option that creates
   a fresh kernel and database handle (depends on R-03).
3. `withDatabase({ driver, seed })` wrapper around existing `setupTestDb`;
   document that fixtures run inside a transaction/truncate cycle.
4. A `snapshot` helper wrapping `Bun.snapshot`/`expect` with a stable path under
   `src/tests/__snapshots__/` per rule 11.
5. A shutdown test that asserts `waitUntil` tasks drain and kernel disposers run
   in reverse order (depends on R-04).

- **Priority:** P1 (items 1–2, 5), P2 (3–4).
- **Breaking changes:** none — additive exports.
- **Acceptance:** `withApp` example in each maintained example app; generated
  tests assert real behavior; CI runs example tests.

## Quality architecture recommendation R-05 — make the gate real (P0)

1. Add `lint` to `scripts/ci-validate.ts`.
2. Include `examples/*` in the workspace loop or a dedicated CI job.
3. Make baseline auto-write opt-in via an explicit `--update-baselines` flag;
   a missing baseline must fail in CI.
4. Add a browser-import gate for `@kwivajs/core` root from client/ui modules
   (ADR decision 12.12).
5. Add a packed-tarball CLI install test (R-02).

## What is already exemplary

- In-process app boot without network ports is the right default.
- Fakes for events, queue and factories are first-class exports.
- Gate baselines are committed and ratchets only shrink.
- Type tests and integration tests have a documented home.

Cross-references: [06-developer-experience.md](06-developer-experience.md),
[16-security-and-reliability.md](16-security-and-reliability.md).
