# 13 — Performance and Scalability

## 1. Method

- Microbenchmarks executed with Bun 1.4.0 on this machine (Windows), importing
  the package source directly, 20,000 iterations after warm-up.
- No end-to-end HTTP benchmark was run in this audit; the identified costs are
  per-request algorithmic costs that can be projected from the microbenchmarks
  and the call graph.

## 2. Measured results

### Route matching (`matchRoute`, rank-sorted linear scan)

| Routes | µs / match | Matches / s |
| ------ | ---------- | ----------- |
| 100    | 10.96      | ~91,000     |
| 1,000  | 45.99      | ~21,700     |
| 5,000  | 354.90     | ~2,800      |

Linear in the number of page nodes, as expected from the source
(`routing/match.ts:205-231`).

### Layout resolution (`resolveLayouts`, 201 layouts)

| Operation      | µs / call | Calls per SSR request | µs / request |
| -------------- | --------- | --------------------- | ------------ |
| resolveLayouts | 91.22     | 3                     | ~274         |

Each call re-evaluates `layoutComponent` for every matched layout
(`pages/layout-resolution.ts:113-141`), and the same chain is resolved in
`layout-data.ts`, `head-merge.ts` and `compose.ts`.

## 3. Server cost model (per document request)

| Stage                      | Cost                                       | Evidence                                        |
| -------------------------- | ------------------------------------------ | ----------------------------------------------- |
| Elysia match               | O(routes) in Elysia                        | `render/server.ts:47-53`                        |
| Owned match                | measured above                             | `route.ts:302`                                  |
| Page lookup                | linear `pages.find`                        | `route.ts:306`                                  |
| Middleware refs            | re-resolved per request                    | `route.ts:74`                                   |
| Layout resolution          | 3 × measured                               | `layout-data.ts`, `head-merge.ts`, `compose.ts` |
| Layout loaders             | I/O bound (parallel)                       | `layout-data.ts:46`                             |
| Page loader                | I/O bound                                  | `route.ts:133`                                  |
| Query discovery (buffered) | up to 3 extra full React renders + 1 final | `query-render.ts:39-50`                         |
| Document render            | 1 Fizz render                              | `document-response.ts`                          |
| Seed serialization         | devalue over the whole payload             | `document.ts:24`                                |

The two dominant framework-imposed costs are the multi-pass query discovery
(full React renders, each walking the page tree) and the repeated layout
resolution. Matching matters at large route counts.

## 4. Browser cost model

- Initial JS: the entry plus the initial route's page and layout chunks (top-level
  await), shared chunks, React.
- Route JS: one chunk per page/layout, loaded on first visit _after_ the
  envelope arrives (`visit.ts:243-248`), a serial waterfall.
- Hydration cost: one `hydrateRoot` over the whole document.
- Navigation latency: network + envelope parse + module load + commit.
- Prefetch overhead: none by default (unwired); if wired, a full server render
  per hovered link.
- Re-render frequency: the whole `NavigatedTree` subtree re-renders on every
  committed visit (context value changes); layouts re-render unless memoized
  by the app.
- Memory retention: route cache entries up to `gcTime`; history snapshots per
  entry; no LRU.
- Cache behavior: 30 s stale / 5 min gc defaults.

## 5. Workload scenarios and expected behavior

| Scenario              | Expected                                    |
| --------------------- | ------------------------------------------- |
| Simple static page    | fast; document render dominates             |
| Dynamic route         | matcher + loader                            |
| Deeply nested layout  | 3 × layout resolution + N loaders           |
| Multiple islands      | per-island roots; only if islands are used  |
| Large loader payload  | devalue serialization ×2 (seed + history)   |
| Concurrent navigation | abort + sequence guard works                |
| Streaming page        | Fizz progressive flush; no query seeding    |
| Many metadata entries | string concatenation; head dedupe absent    |
| Large route tree      | measured linear match cost                  |
| High-concurrency SSR  | per-request isolation; CPU bound by renders |

## 6. Comparisons

No like-for-like benchmark against Hono/Elysia/Nitro/React Router was executed
in this audit; publishing one requires equal rendering work, hardware and
dependency versions, which was out of scope here. The repository has `bench/`
for ORM benchmarks only. Any claim that Kwiva is faster because it runs on Bun
is rejected: the measured costs are framework-level and independent of the
runtime.

## 7. Bottleneck ranking

1. Query discovery multi-pass rendering (buffered documents).
2. Repeated layout resolution (3× per request).
3. Linear route matching at large trees.
4. Linear page lookup per match.
5. Serial data-then-module waterfall on the client.
6. Whole-tree re-render per navigation.

## 8. Reproducible benchmark instructions

```bash
# route matcher
bun -e 'import { buildTree, matchRoute } from "./packages/ui/src/routing/index.ts";
const n=1000; const d=[]; for(let i=0;i<n;i++) d.push({id:"p"+i,kind:"page",path:"/s"+i+"/:id",mode:"exact",source:"p"});
const t=buildTree(d); const t0=performance.now();
for(let i=0;i<20000;i++) matchRoute(t,"/s"+(n-1)+"/42");
console.log((performance.now()-t0)/20000*1000,"us/match");'
```

```bash
# layout resolution
bun -e 'import { resolveLayouts } from "./packages/ui/src/pages/layout-resolution.ts";
const l=[{path:"root.tsx",module:{default:()=>null}}];
for(let i=0;i<200;i++) l.push({path:"s"+i+"/layout.tsx",module:{default:()=>null}});
const t0=performance.now(); for(let i=0;i<20000;i++) resolveLayouts("/s199/deep",l);
console.log((performance.now()-t0)/20000*1000,"us/resolve");'
```

Hardware note: numbers are machine-specific; compare ratios and scaling, not
absolute values, on other hardware.
