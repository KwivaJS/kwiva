# Performance analysis (current state)

> **Snapshot note (2026-12-10):** this document records the pre-Wave-1 analysis.
> Wave 1 replaced the HTTP dispatch and improved ping from 2.63× to 1.78× of bare
> Bun. The current numbers are in `../06-performance/benchmark-design.md` and
> `../11-implementation/wave-1-report.md`.

> Measured locally on 2026-12-10. Environment: Windows x64, Bun 1.4.0,
> bombardier built with Go 1.25, 32 connections, 3 s per case, fresh server
> process per case, single run. The harness lives outside the repository;
> methodology mirrors `bench/run.ts`. Latency converted from bombardier's
> microseconds to milliseconds.

## 1. Cross-framework comparison (Measured)

| Scenario                 | bare Bun | Hono 5.0 | H3 2.0.8 | Elysia 1.4.32 |  **Kwiva** |     Kwiva vs Bun |
| ------------------------ | -------: | -------: | -------: | ------------: | ---------: | ---------------: |
| ping (static text)       |   31,989 |   31,410 |   20,101 |        32,351 | **12,144** | **2.63× slower** |
| param (`/id/1?name=bun`) |   26,217 |   28,576 |   19,751 |        18,503 |  **9,370** | **2.80× slower** |
| json (POST echo)         |   22,471 |   16,938 |   17,996 |        20,644 |  **8,356** | **2.69× slower** |
| mw3 (3 no-op middleware) |   29,535 |   27,454 |   25,141 |        35,434 | **15,382** | **1.92× slower** |

Startup (spawn → first successful request):

| Framework |  Startup (ms) |
| --------- | ------------: |
| bare Bun  |         40–50 |
| Hono      |         57–88 |
| H3        |        93–178 |
| Elysia    |       119–560 |
| **Kwiva** | **532–1,072** |

## 2. Caveats (must be read with the numbers)

- Windows loopback is not a production environment; absolute RPS is far below a
  Linux server. **Relative** ranking across frameworks on the same machine is the
  valid signal.
- Elysia measured is the **stable 1.4 line**, while Kwiva internally uses
  **Elysia 2.0.0-rc.7**. This favors Elysia in the comparison and does not change
  the conclusion.
- Startup measures source-mode imports (TypeScript transpiled by Bun), not a
  published build. It is a real DX/CI number, not a production cold-start claim.
- Memory, CPU utilization, sustained p99 and WebSocket throughput were **not**
  measured in this pass. They remain open.

## 3. Interpretation

Kwiva is 1.9–2.8× slower than bare Bun and ~2× slower than stable Elysia on the
same workloads. This is too large to be micro-optimization noise and is
consistent with the structural findings:

1. **Two dispatch systems per request**: Elysia's compiled router + the entire
   Kwiva pipeline inside `beforeHandle` (`http/src/server/mount.ts:81-105`).
2. **Context construction** allocates ~17 closures, a `Set`, and an unused
   `Response` per request (`http/src/pipeline/context.ts:287-355`;
   `core/src/context/context.ts:127-129`).
3. **Middleware runner** allocates one `next` closure per middleware per request
   (`http/src/pipeline/before-handle.ts:80-88`).
4. **Seven ALS scopes** in the process, several entered per request
   (`core/src/context/*`; `http/src/pipeline/before-handle.ts:203-212`).
5. **Per-request child logger and random UUID** when no request id header exists
   (`core/src/context/context.ts:134-141`).
6. **Dual body handling**: Elysia parses, then Kwiva may parse again or validate
   (`http/src/pipeline/input.ts:107-119`).

## 4. Source-level hot spots (not yet benchmarked individually)

### HTTP

- Header/cookie records parsed once per request (`context.ts:165-191`) but still allocated.
- `sourceOf` + `definedOverrides` allocate two more records per request.
- Handler values without staged headers are serialized by Elysia (good); any staged
  header forces `Response.json` (changes content type) (`before-handle.ts:270-274`).
- Rate-limit buckets unbounded and process-global (`middleware/rate-limit.ts:26-42`).
- WebSocket inbox unbounded (`websocket/queue.ts:1-7`).

### Core

- Every cache/KV access JSON-encodes with recursive Date tagging through Keyv
  (`core/src/store/encoding.ts:22-59`; no native memory driver, no batch ops).
- Every log call constructs a fresh evlog logger (`core/src/logger/logger.ts:29-51`).
- Cache tag writes are O(tags × round-trips) with no locking (`cache/cache.ts:273-295`).

### Data

- `chunk`/`lazy` use OFFSET paging → O(n²) on large tables (`query/actions/iterate.ts:25-75`).
- `searchAcross` queries models sequentially and over-fetches (`search/search-across.ts:93-139`).
- REST list runs a second full count (`rest/routes.ts:215`).
- Every `save()` opens a transaction (`model/instance/persist.ts:26-32`).
- `loadWith` shallow-copies every instance per relation level (`relations/planner.ts:37`).

### Tooling

- `kwiva dev` polls the whole tree every 250 ms and spawns `bun -e` subprocesses for generation markers
  (`cli/src/server/dev.ts:74-128`; `commands/dev.ts:72-123`).
- Client build runs three page-collection passes and multiple `assembleApp` calls
  (`cli/src/server/build.ts:265-272`).
- Panel boot writes generated pages into the app source tree
  (`testing/src/boot/panel.ts:39`; `panel/src/build/pages.ts:27-57`).

## 5. Assessment

The performance problem is architectural first: the request path pays for a
full application pipeline inside a second framework's hook. Optimizing
individual functions without changing that structure can recover some
percentage, not the 2.5×. The greenfield HTTP design (`03-greenfield-architecture/http-engine.md`)
targets ≤1.15–1.6× of bare Bun by compiling one pipeline and allocating one
context per request.

Full budget and benchmark design: `06-performance/performance-budgets.md`,
`06-performance/benchmark-design.md`.
