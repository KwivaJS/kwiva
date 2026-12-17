# Release criteria (v1.0)

> A release is allowed only when every box is checked with evidence.

## 1. Functional

- [ ] Every P0 and P1 item in `feature-scope.md` is complete.
- [ ] No shipped package exports a stub (`panel:build`, `panel:doctor`, `config:cache`
      either implemented or removed).
- [ ] `bun run ci` is green on a clean checkout (typecheck, lint, unit, examples,
      build, functionality).
- [ ] All four examples (`minimal`, `api`, `modular`, `saas`) typecheck and their
      tests pass.
- [ ] `bun run verify:pack` installs the packed CLI and runs it.
- [ ] `bun run verify:scaffold` creates, installs, tests and serves a fresh app.

## 2. Runtime quality

- [ ] Ping ≤1.15× bare Bun; param/json/mw3 within their budgets (or a written
      exception with evidence).
- [ ] Startup ≤250 ms for a minimal app, ≤400 ms built reference app.
- [ ] Two apps boot, serve and close in one process with isolated DB/cache/KV.
- [ ] Shutdown completes within the timeout under load, aggregating errors.
- [ ] WebSocket requests enforce the same auth/validation as HTTP (parity test).
- [ ] No unbounded queue/map in a shipped path without a documented bound.

## 3. Security

- [ ] No open Critical/High finding from `01-current-state/security-analysis.md`
      (TD-01..04 fixed and tested).
- [ ] Cookie policy tested (HttpOnly/Secure/SameSite/Prefix).
- [ ] Dependency audit reviewed; the Elysia RC is no longer in the runtime path
      (or an explicit signed exception).
- [ ] Rate limiting works with a shared store when configured.

## 4. Data correctness

- [ ] Relations: zero N+1 and consistent tenant/soft-delete scopes.
- [ ] Migration generation applies twice safely; rollback is all-or-nothing.
- [ ] Auto-REST (if shipped) has parser tests for operators, grouping, scoping and
      field mapping.
- [ ] Search index generated and queried.

## 5. Types and API

- [ ] Type tests (positive and negative) pass for route/context/client/model/DI.
- [ ] No engine type in any public `.d.ts`.
- [ ] Public API reference generated and drift-checked.
- [ ] Every app-facing factory has a generator and docs entry.

## 6. Documentation

- [ ] Migration guide covers every break in `breaking-changes.md`.
- [ ] Each package README is accurate against the code.
- [ ] `docs/framework` reconciled or clearly marked historical.
- [ ] Changelog and release notes written.

## 7. Process

- [ ] Changesets for every package.
- [ ] Version decision recorded (1.0.0 vs 2.0.0 depending on publish history).
- [ ] Dry-run publish of all packages succeeds.
- [ ] Release checklist signed by the maintainer.

## Sign-off

| Area         | Owner | Evidence      | Date |
| ------------ | ----- | ------------- | ---- |
| HTTP/runtime |       | bench + suite |      |
| Kernel/DI    |       | tests         |      |
| Data         |       | integration   |      |
| Security     |       | audit         |      |
| Types        |       | type tests    |      |
| Docs         |       | links         |      |
| Release      |       | pack/scaffold |      |
