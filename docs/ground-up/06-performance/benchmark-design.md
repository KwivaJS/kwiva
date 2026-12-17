# Benchmark design

> How Kwiva performance is measured: fair, reproducible, and honest about limits.

## 1. Harness

- Location: an isolated workspace outside the repository (no product source is
  touched). The existing `bench/` stays as the Kwiva-only harness.
- Load generator: bombardier (Go), built locally.
- Each case: fresh server process, warm client, fixed duration, fixed connections.
- Recorded metadata: Bun version, OS/arch, generator version, duration,
  connections, route table, framework versions, git state.

## 2. Results (Measured 2026-12-10)

Windows x64, Bun 1.4.0, bombardier, 32 connections, 3 s, single run.

**Post-Wave-1** (Bun-native HTTP engine; see `../11-implementation/wave-1-report.md`):

| Scenario  | bare Bun | Hono 5.0 | H3 2.0.8 | Elysia 1.4.32 |  Kwiva |
| --------- | -------: | -------: | -------: | ------------: | -----: |
| ping      |   85,525 |   83,800 |   62,909 |        77,058 | 47,941 |
| param     |   82,675 |   73,998 |   57,349 |        65,751 | 33,263 |
| json POST |   56,342 |   50,265 |   45,737 |        52,983 | 33,724 |
| mw3       |   56,291 |   41,047 |   42,224 |        41,064 | 25,061 |

Startup: bare Bun 25–30 ms, Hono 27–49, H3 47–95, Elysia 70–119, Kwiva 154–248.

**Pre-Wave-1** Kwiva for reference: ping 12,144, param 9,370, json 8,356, mw3 15,382,
startup 532–1,072 ms (measured under heavy machine load; the same-run ratio vs bare
Bun is the valid comparison).

## 3. Workloads

### Runtime (v1)

1. plaintext static
2. JSON static
3. dynamic 1 param
4. dynamic 3 params
5. 1 / 3 / 5 no-op middleware
6. validated query
7. validated body
8. error response
9. 100-route table, first/last route
10. controller + service
11. DI-resolved handler
12. DB-backed list (PGlite)
13. streaming response
14. WebSocket echo
15. startup time
16. memory after N requests

### Micro (per layer)

- Router matching (static/dynamic/wildcard, 100 routes).
- Context construction (allocations).
- Middleware runner.
- Validation per section.
- Response shaping.
- Runtime scope entry.

## 4. Fairness rules

- Identical routes, identical response bodies, identical status codes.
- Same machine, same Bun, one process at a time, no other load.
- Framework versions recorded; unavailable frameworks excluded, never approximated.
- No framework-specific tricks that the others could not use.
- Latency is reported in ms after converting bombardier's microseconds.
- At least 3 runs with the median reported before a number is used in a budget (current table is a single run and is marked preliminary).

## 5. Known limitations

- Windows loopback is slower and noisier than Linux; relative numbers only.
- Elysia measured is stable 1.4 while Kwiva uses Elysia 2 RC.
- Source-mode imports inflate startup vs a published build.
- Client and server share the machine.

## 6. Reporting format

JSON artifact plus a Markdown table (same shape as `bench/results.md`), committed
with the docs so a claim can always be traced to a run.
