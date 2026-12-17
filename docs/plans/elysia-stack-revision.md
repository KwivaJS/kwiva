# Plan — Elysia (server) + Eden/TanStack Query (client stack) revision

**Status**: Executed · **Date**: 2026-10-01
**ADR**: new `ADR-0011-elysia-http-engine.md` + new `ADR-0012-client-stack.md`;
`ADR-0001` and `ADR-0002` marked Superseded.
**Scope**: documentation + phase-plan changes only. No implementation code exists yet
(implementation starts at milestone M3, `docs/phases/M3-http.md`).

> **Amended 2026-10-01 by `docs/plans/convention-assembly-revision.md`
> (ADR-0013).** `defineClient` no longer exists (config-built `client`
> singleton), `defineLayout` no longer exists (folder layouts), and
> `defineDatabase`/`defineAuth` are plain config sections in `src/config/`.
> Where this plan names those factories below, read them as the surface as it
> stood at execution time; the authoritative M4 batch detail now lives in
> `M4-ui.md` (batch 4.3 = client singleton + typed proxy).

---

## 1. Goal

Replace the original HTTP/RPC stack (Bun.serve dispatcher + oRPC) with
**Elysia v2** as the single server/route engine, and restore the client stack
as a standalone `@kwivajs/client` package sealed over **Eden Treaty** +
**TanStack Query**.

| Role                                | Old                                         | New                                                                     |
| ----------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------- |
| HTTP server / route engine          | Bun.serve dispatcher (ADR-0001)             | **Elysia** (ADR-0011)                                                   |
| Route/RPC core, contract validation | oRPC (ADR-0002)                             | **Elysia route builder** + Standard Schema (Valibot default) (ADR-0011) |
| WebSocket transport                 | oRPC WS adapter                             | **Elysia `.ws()`** (ADR-0011); client link = Eden (ADR-0012)            |
| Client package                      | "absorbed into `@kwivajs/ui`" (drift)       | **standalone `@kwivajs/client`** (ADR-0012, restores ADR-0006)          |
| Client transport                    | (none — absorbed)                           | **Eden Treaty** (ADR-0012)                                              |
| Client data cache                   | (none — absorbed)                           | **TanStack Query v5** (ADR-0012)                                        |
| Router                              | owned zero-dep design (TanStack Router-era) | **unchanged — user decision D6**                                        |

### In scope

- ADR-0011 (server) and ADR-0012 (client stack) recorded; ADR-0001/0002
  superseded; stale ADR references in ADR-0005/0006/0007/0009 fixed.
- Every framework doc that names Bun.serve/oRPC as engine truth (footprint
  grep, §5).
- **M3 phase plan** rewritten for Elysia batches; **M4 phase plan** un-absorbs
  `@kwivajs/client` (batches 4.3–4.5, gate); M0 seal rows + 10th stub;
  00-master-plan package/phase tables → 10 packages.
- Engine-seal expectations updated (`AGENTS.md`, coding standard).
- `docs/research/07-elysia.md` copied verbatim from archive (provenance).
- This plan document itself.

### Out of scope (see §10)

- Vite workstream (parked, D9); Nitro (not adopted, D8); router replacement
  (rejected, D6); `archive/` deletion (pending user confirmation); all
  implementation code (M3/M4 execute this plan).

---

## 2. Decisions (locked)

### D1 — Elysia v2 replaces Bun.serve + oRPC; one ADR for the server

ADR-0011 supersedes ADR-0001 **and** ADR-0002 (both engine decisions for
`@kwivajs/http`). Pin `elysia@^2.0.0-beta` (`2.0.0-beta.20` = `next`);
documented fallback `elysia@1.4.30` (stable) if the beta line fails the M3
gate. Elysia runs on Bun.serve beneath the seal — Bun remains the runtime.

### D2 — Bun runtime stays; evLog stays

Bun remains runtime/package manager/Bun.SQL (ADR-0010 unchanged). evLog
(ADR-0004) remains the logger; Elysia lifecycle hooks feed the existing
evlog/OTel spans instead of a new telemetry engine. No ADR for either.

### D3 — Valibot default, Standard Schema contract, no TypeBox

Route contracts are Standard Schema — **Valibot** (`1.5.0`) by default,
Zod permitted. TypeBox's `t` never appears in the app-facing surface.
Valibot is app-facing like React (no stack-table row); it is not sealed
engine-wise but is the documented default.

### D4 — `@kwivajs/client` restored as a standalone package

03/05/09/11 + ADR-0006 win over the `06-package-map.md:46` and
`M4:88-98` "absorbed into `@kwivajs/ui`" drift. `absorbed into` wording is
removed everywhere (zero matches outside ADR-0012's explanation of the
correction).

### D5 — Client engines: Eden Treaty + TanStack Query

Sealed inside `@kwivajs/client` only:

- `@elysia/eden` — typed transport (HTTP + WS link), version-locked with
  the Elysia server.
- `@tanstack/react-query` `5.104.0` — backs the data hooks (keys,
  invalidation, rehydration). App code sees only Kwiva hooks.

### D6 — Keep TanStack Router; no router engine added

The router design (owned, zero-dep, per research/04) is unchanged.
`react-router@8.4.0` and Kita HTML candidates were evaluated and rejected —
both Kita options are server renderers, not routers, and Kita would replace
React. research/04 stays verbatim. No router row is added to the stack table.

### D7 — Two ADRs, not one

ADR-0011 (scope `@kwivajs/http`) and ADR-0012 (scope `@kwivajs/client`). Client
stack is a distinct decision with a distinct owner package.

### D8 — Nitro v3: not adopted

Every archived-Nitro capability is already covered: server (Elysia), route
rules (`11-server.md:907-932`), `defineTask` (M6), queue (M6), events (M7),
deploy = the `kwiva` binary (M8). Only gap = a cache backend, which is a
future `@kwivajs/data`/redis decision, not now.

### D9 — Vite workstream parked; zero Vite edits

Rejected/deferred. Sole exception: `M4-ui.md:36` rewords "Bun.serve" → "the
Elysia server" because it is engine-truth wording inside an otherwise
untouched file.

---

## 3. Verified ecosystem facts

Sources fetched 2026-10-01:

- **Elysia** — `1.4.30` latest; `2.0.0-beta.20` on `next`
  (`elysia@^2.0.0-beta` per D1). Bun-first, `Request`/`Response` edge,
  `.ws()` for WebSocket, lifecycle hooks matching the documented pipeline
  names (ADR-0011 records the 1:1 mapping). `.static()` plugin sealed in
  `@kwivajs/http`.
- **Valibot** — `1.5.0`; implements Standard Schema, accepted by Elysia for
  route validation. Zod also Standard Schema-compliant (permitted alternate).
- **`@elysia/eden`** — `1.4.9`; must be version-locked with the Elysia line
  (server/client protocol compat — R5).
- **TanStack Query** — `@tanstack/react-query` `5.104.0` (React 18/19).
- **react-router** `8.4.0`, **wouter** `3.13.0`, **@elysiajs/html** —
  evaluated (D6/research), not adopted.

Version matrix recorded in ADR-0011/ADR-0012; pinned at implementation:

```jsonc
// packages/http/package.json (M3)
{ "dependencies": { "elysia": "^2.0.0-beta" } }   // fallback "1.4.30"
// packages/client/package.json (M4)
{ "dependencies": { "@elysia/eden": "<lockstep>", "@tanstack/react-query": "^5.104.0" } }
```

---

## 4. Target architecture

### 4.1 Seal map

```
@kwivajs/http
├─ elysia               (server, route compilation, .ws(), static, hooks — the ONLY file set importing it)
└─ framework code       (defineController, pipeline mapping, presence, channels,
                         openapi, stream, error mapping)

@kwivajs/client
├─ @elysia/eden         (typed HTTP + WS transport — only here)
├─ @tanstack/react-query(client cache behind data hooks — only here)
└─ framework code       (defineClient, useList/useResource/useMutation/
                         useInfiniteList/invalidate, useWsSubscription,
                         useConnectionState)
```

Engine-seal gate additions (M0): `'elysia'` → `@kwivajs/http` only;
`'@elysia/eden'` / `'@tanstack/*'` → `@kwivajs/client` only; `'bun'` raw import
→ `@kwivajs/data` only (`SQL` production dialect); `'react'` → `@kwivajs/ui`
**and** `@kwivajs/client` (client exports hooks).

### 4.2 Package topology (10 packages)

The 06-package-map drift is corrected: `@kwivajs/client` exists with
deps `core, http, auth` (matching 03-architecture's topology lines); `@kwivajs/ui`
deps gain `client`; ui keeps `definePage`/`defineLayout`/SSR only. Master plan
and M0 stub list go 9 → 10.

### 4.3 Pipeline mapping (ADR-0011)

Documented phases (`11-server.md#request-lifecycle`, anchor frozen) map 1:1
onto Elysia hooks: `onRequest → onParse → onTransform → beforeHandle →
[handler] → afterHandle → mapResponse → onError → onStop`. `onParse` validates
against the route's Standard Schema contract. Hook names in docs do not
change; ADR-0011 records the mapping.

---

## 5. Documentation change set (file-by-file, as executed)

| #   | File                                                            | Change                                                                                                                                                                                                                                                 |
| --- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `docs/plans/elysia-stack-revision.md`                           | **NEW** — this plan                                                                                                                                                                                                                                    |
| 2   | `docs/framework/adr/ADR-0011-elysia-http-engine.md`             | **NEW** — Accepted: Elysia v2 pin + fallback, Standard Schema/Valibot, Bun.runtime-only, supersedes ADR-0001+0002, lifecycle mapping, M3 re-verify gate                                                                                                |
| 3   | `docs/framework/adr/ADR-0012-client-stack.md`                   | **NEW** — Accepted: standalone `@kwivajs/client`, Eden transport, TQ v5 cache, no router engine, seal groups, M4 un-absorb                                                                                                                             |
| 4   | `docs/framework/adr/ADR-0001-bunserve-http-runtime.md`          | Frontmatter `status: Superseded by ADR-0011` + header note                                                                                                                                                                                             |
| 5   | `docs/framework/adr/ADR-0002-orpc-rpc-core.md`                  | Frontmatter `status: Superseded by ADR-0011` + header note                                                                                                                                                                                             |
| 6   | `docs/framework/adr/ADR-0005-vite-toolchain.md:24`              | `ADR-0001` → `ADR-0011`                                                                                                                                                                                                                                |
| 7   | `docs/framework/adr/ADR-0006-defineclient-factory.md:12`        | `ADR-0002` → `ADR-0011`                                                                                                                                                                                                                                |
| 8   | `docs/framework/adr/ADR-0007-definecontroller-signatures.md:83` | `ADR-0002` → `ADR-0011`                                                                                                                                                                                                                                |
| 9   | `docs/framework/adr/ADR-0009-definex-surface-covenant.md:60-62` | Sealed-engine list → Elysia (0011), Eden/TanStack Query (0012), Kysely/… (0010), evlog, Vite                                                                                                                                                           |
| 10  | `docs/framework/01-executive-summary.md:36-37,49-50,65`         | HTTP bullet → Elysia (ADR-0011); client bullet + Eden/TQ (ADR-0012); promise line refs → 0011/0006                                                                                                                                                     |
| 11  | `docs/framework/03-architecture-overview.md:24-27,44-47,64,90`  | Sealed-engines box (62-char lines verified) → Elysia/Eden/TQ; lifecycle bullets → Elysia/Standard Schema; promise ref; bootstrap ref                                                                                                                   |
| 12  | `docs/framework/04-stack-decision.md:11-13,29-34`               | Rows → Elysia/Valibot/WS/Eden/TQ (ADR-0011/0012); Why bullets rewritten                                                                                                                                                                                |
| 13  | `docs/framework/05-responsibility-matrix.md:11-12,23-24,35`     | Engine rows → Elysia/Eden/TQ; ownership sentence names core+client exceptions; client deps → core, http, auth                                                                                                                                          |
| 14  | `docs/framework/06-package-map.md:18-22,46-55`                  | http section → Elysia; **NEW `@kwivajs/client` section**; ui section loses defineClient/hooks, gains client dep                                                                                                                                        |
| 15  | `docs/framework/07-feature-catalog.md:231,352`                  | defineClient blurb refs ADR-0012; ownership row `ui` → `client`                                                                                                                                                                                        |
| 16  | `docs/framework/09-client.md:24,94-95,+data-hooks intro`        | ADR-0002 → 0011; WS paragraph → Eden link/Elysia `.ws()`; hooks intro notes TQ backing (ADR-0012)                                                                                                                                                      |
| 17  | `docs/framework/11-server.md:8-10,22,24,172,217,224,559,899`    | Lifecycle intro → Elysia; onParse/onBeforeHandle refs; contract refs; WS section → Elysia `.ws()` + Eden link; dispatcher word; API-design intro → Standard Schema; SSE line → ADR-0011                                                                |
| 18  | `docs/framework/README.md:26,37`                                | ADR range → 0001–0012; one-paragraph engines sentence → Elysia/Eden/TQ                                                                                                                                                                                 |
| 19  | `README.md:23`                                                  | ADR range → 0001–0012                                                                                                                                                                                                                                  |
| 20  | `AGENTS.md:18,21`                                               | Engine list → Elysia, Eden, TanStack Query, …; ADR range → 0001–0005, 0010–0012                                                                                                                                                                        |
| 21  | `docs/engineering-coding-standard.md:5,46`                      | Engine list + rule 3 ADR refs → 0001–0005, 0010–0012                                                                                                                                                                                                   |
| 22  | `docs/phases/00-master-plan.md:16-17,81-99,100-108`             | Phase rows (M3 Elysia; M4 = ui+client); package table 9 → 10 with client row; totals → 10 packages                                                                                                                                                     |
| 23  | `docs/phases/M0-foundation.md:25,51-60,75,91-98,161`            | 10 stubs (+client); seal rows: bun→data SQL, elysia→http, eden/tanstack→client, react→ui+client                                                                                                                                                        |
| 24  | `docs/phases/M3-http.md`                                        | **Full rewrite** — batches: 3.1 Elysia bootstrap (pin + fallback check), 3.2 Elysia route builder (Standard Schema, no TypeBox), 3.3 lifecycle-as-Elysia-hooks, 3.4 errors (unchanged), 3.5 WS via `.ws()`, 3.6 OpenAPI/SSE/exports; gate/DONE wording |
| 25  | `docs/phases/M4-ui.md:3,36,92-172,175-211,214-241`              | Goal = ui+client; **:36 Bun.serve→Elysia (the D9 exception)**; 4.3/4.4 → `packages/client` with Eden/TQ installs + seal checks; 4.5 exports drop client surface; gate typechecks client + two changesets                                               |
| 26  | `docs/research/07-elysia.md`                                    | **Copied verbatim** from archive (provenance; stale "never imports elysia" header stays)                                                                                                                                                               |

Anchor/`grep` sweep after execution: see §7.

---

## 6. Implementation plan (what M3/M4 will build, in order)

Phase-plan files carry authoritative batch detail:

1. **M3 3.1** — Elysia bootstrap: `createServer`, `AppServer`, static assets,
   Vite dev middleware; beta pin verified or fallback recorded (R1).
2. **M3 3.2** — `defineController` + route builder compiling to Elysia
   routes; Standard Schema contracts (Valibot); `api.ws` → `.ws()`.
3. **M3 3.3/3.4** — lifecycle hook mapping + error/validation mapping
   (parallel).
4. **M3 3.5/3.6** — presence/channels over Elysia WS; OpenAPI + SSE +
   exports; seal/graph gates.
5. **M4 4.3** — `@kwivajs/client` stub surface: typed proxy over Eden (as
   amended: the config-built `client` singleton, ADR-0013).
6. **M4 4.4** — data hooks over TanStack Query + WS hooks.
7. **M4 4.5** — SSR/hydration (ui) + split exports + two changesets.

---

## 7. Gates and verification

| Gate          | Expectation                                                                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine-seal   | `elysia` only under `packages/http/src/**`; `@elysia/eden`/`@tanstack/*` only under `packages/client/src/**`; `{ SQL } from 'bun'` only in `packages/data/src/dialect/bun-sql.ts`; `react` in ui + client — M0 checklist matches |
| Graph gate    | unchanged — client edges (`core, http, auth`) already match 03-architecture topology                                                                                                                                             |
| Docs sweep 1  | `oRPC\|Bun.serve\|ADR-0001\|ADR-0002` outside `adr/`+`research/` → **zero** (ADR refs in 0005/0006/0007/0009 rewritten; superseded ADRs carry only their own titles)                                                             |
| Docs sweep 2  | `absorbed into` → only ADR-0012 explaining the correction (+ M6's unrelated `@kwivajs/tasks`)                                                                                                                                    |
| Docs sweep 3  | `typebox` (case-insensitive) → zero in framework docs                                                                                                                                                                            |
| Docs sweep 4  | `react-router\|wouter\|@elysiajs/html` → only research/plan (rejected candidates)                                                                                                                                                |
| Docs sweep 5  | `@elysia/eden\|@tanstack/react-query` → only ADR-0012, plan, 06, 09, 04-stack rows, M0, M4                                                                                                                                       |
| Diagram check | 03-architecture box lines all 62 chars (em dash = 1 char)                                                                                                                                                                        |
| Vite check    | `ADR-0005`, research/03-viteplus untouched; only M4:36 among Vite-adjacent lines                                                                                                                                                 |
| Cross-refs    | ADR-0011 ↔ ADR-0012 ↔ plan ↔ M3 ↔ M4 ↔ M0 coherent; anchors `#request-lifecycle`, `#websocket-routes` intact                                                                                                                     |

This execution (docs only) verifies: every edited file re-read for coherence,
and the sweeps above pass.

---

## 8. Risks and mitigations

| #   | Risk                                                                              | Mitigation                                                                                                                                                           |
| --- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | **Elysia v2 beta churn** — API shifts before stable                               | Pinned `^2.0.0-beta` with documented fallback `1.4.30`; M3 3.1 re-verify gate records which line shipped (ADR-0011)                                                  |
| R2  | **Eden/Elysia version lockstep** — protocol mismatch                              | Same-version policy recorded in ADR-0012; client install checks lockstep in M4 4.3                                                                                   |
| R3  | **Pipeline semantics drift** — Elysia hook behavior ≠ documented phase table      | 1:1 mapping recorded in ADR-0011; `#request-lifecycle` anchor frozen; M3 3.3 integration tests assert order                                                          |
| R4  | **Contract model gap** — oRPC gave type inference for free                        | Standard Schema gives input types; output typing is framework-owned inference on the builder — M3 3.2 is the spike; fallback = strengthen types in `RouteDefinition` |
| R5  | **WS behavior differences** — `.ws()` vs oRPC adapter (async generators)          | M3 3.5 adapter keeps the documented async-generator surface; `#websocket-routes` wording frozen                                                                      |
| R6  | **Package-count drift** — 9 vs 13 pre-existing mismatch                           | Scope = add `client` → 10 (master plan + M0); the wider 13-package 03-topology divergence (config/vite/tasks) is untouched pre-existing drift                        |
| R7  | **React import scope** — client exporting hooks widens the seal                   | M0 seal row explicitly allows `react` in ui + client; graph gate unaffected                                                                                          |
| R8  | **TanStack Query SSR/hydration** — data-hook SSR story                            | M4 4.4 keeps "server prefetch binds initial data"; hydration details owned by TQ's dehydrated-state path (ADR-0012)                                                  |
| R9  | **Vite dev middleware inside Elysia** (M4:36) — integration shape                 | Single reworded line; actual wiring is an M3/M4 implementation question, parked with the Vite workstream (D9)                                                        |
| R10 | **Stale cross-references** — hidden oRPC/Bun.serve mentions in un-grepped corners | §7 sweep runs over the whole tree, excluding `adr/` + `research/` provenance                                                                                         |

---

## 9. What does **not** change

- The `defineX` surface, ADR-0007 controller signatures, route-id scheme,
  lifecycle phase names, and all frozen anchors.
- Bun runtime/PM/Bun.SQL (ADR-0010), evlog (ADR-0004), Vite (ADR-0005),
  auth/jobs/events engines (their ADRs stay scheduled with their milestones).
- The owned router design (research/04) — D6.
- `docs/research/` copied provenance files — verbatim, never edited.
- M2/M5/M6/M7/M8 batch content (except no engine-naming drift was present).

---

## 10. Deferred / out of scope

- **Vite workstream** — rejected/deferred (D9): moon/Husky defaults, gate
  spelling — unanswered; `research/03-viteplus.md` + ADR-0005 untouched.
- **Nitro v3** — not adopted (D8); revisit only if a cache backend decision
  lands (`@kwivajs/data`/redis).
- **Router replacement** — rejected (D6); Kita/React Router/wouter evaluated.
- **`archive/` deletion** — pending user confirmation (separate task).
- Implementation code — M3/M4 execute §6.
- Pre-existing 13-vs-10 package-count divergence in 03-architecture vs
  master-plan (R6) — not repaired beyond adding `client`.

---

## 11. Execution checklist (this session — docs only)

- [x] Copy `docs/research/07-elysia.md` verbatim from archive
- [x] Write `docs/framework/adr/ADR-0011-elysia-http-engine.md`
- [x] Write `docs/framework/adr/ADR-0012-client-stack.md`
- [x] Mark ADR-0001 + ADR-0002 superseded; fix refs in ADR-0005/0006/0007/0009
- [x] Edit files per §5 (#10–#21)
- [x] Phase edits (#22–#25): 00-master-plan, M0, M3 rewrite, M4 un-absorb
- [x] Write this plan
- [x] Grep sweeps per §7 (final pass — all green; TypeBox matches are
      prohibition statements only; ADR-0001/0002 matches are ADR ranges)
- [x] Final coherence pass: ADR-0011 ↔ ADR-0012 ↔ plan ↔ M3 ↔ M4 ↔ M0
