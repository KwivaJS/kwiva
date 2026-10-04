# Target Architecture

This describes the architecture Kwiva should have once the findings in
files 01–04 are resolved. It is a correction and completion of the
*existing* architecture (ADRs 0001–0023, the 17-package layout), not a
redesign — nothing here proposes moving a package's core responsibility;
every change is either (a) fixing a manifest/leak bug, (b) resolving a
documented-vs-actual conflict in favor of whichever side is load-bearing
(usually the code, per file 02's reasoning), or (c) filling a gap the
existing ADR set already anticipated but the code hasn't reached yet.

## 1. Dependency graph (target state)

```
                         ┌────────┐
                         │  cli   │  (depends on ~everything; nothing depends on it)
                         └───▲────┘
                             │
        ┌──────────┬────────┼─────────┬──────────┬───────────┐
        │          │        │         │           │           │
   ┌────┴───┐ ┌────┴───┐┌───┴────┐┌───┴────┐ ┌────┴───┐ ┌─────┴────┐
   │  auth  │ │ testing││ studio ││   mcp  │ │  react │ │  services│  (Mn+)
   └───┬────┘ └───┬────┘└───┬────┘└───┬────┘ └────┬───┘ └────┬─────┘
       │          │         │         │           │           │
       │      ┌───┴─────────┴──┐  ┌───┴────┐  ┌───┴───┐       │
       │      │      http      │  │  data  │  │ router│       │
       │      └───┬─────────┬──┘  └───┬────┘  └───┬───┘       │
       │          │         │         │           │           │
       │      ┌───┴───┐     └────┬────┘       ┌───┴───┐       │
       └──────┤ config│          │            │ schema│       │
              └───┬───┘          │            └───┬───┘       │
                  │              │                │           │
                  └──────┬───────┴────────────────┘           │
                         ┌┴────────┐                           │
                         │  core   │◄──────────────────────────┘
                         └─────────┘

   client ──► core                    (structural seam avoids http)
   queue ──► events ──► core, data    (Mn+, stub today)
```

This is the graph `test/functionality/graph.test.ts` already enforces
acyclicity for; the diagram adds the two structural-seam edges (`client`,
and `react`'s *intended* relationship to `client`) that the manifest
currently gets half-right (Rule 2/F-PKG-01) and shows `queue → events`
explicitly as the direction to preserve once those stubs are implemented
(package review, "Stub packages" section, point 2).

## 2. Package responsibility table (target, with placement decisions
   resolved)

| Package | Owns | Depends on | Does not depend on (by design) |
|---|---|---|---|
| `core` | Logging, correlation context, redaction, `RouteRules` type | nothing `@kwiva/*` | everything else — the one true leaf |
| `schema` | Field DSL, Model IR (frozen, additive-only) | nothing `@kwiva/*` | everything — a leaf, like `core` |
| `config` | `defineConfig`, config-folder loading, env validation | `core` | `http`, `data` |
| `data` | `defineModel`, `defineSeeder`, query/CRUD engine, migrations, relations | `core`, `schema` | `http` (data never renders a response) |
| `http` | `defineApp`, `defineController`, `defineMiddleware`, `defineWebSocket`, `defineMacro`, **`defineTask`** (new), **`definePolicy`/`defineGate`** (new) | `core`, `config`, `data`, `schema` | `react`, `client` |
| `auth` | `defineAuth`, `defineTenancy` | `core`, `config`, `http` | `data` directly (works through `RequestContext`/resolvers `http` already exposes) |
| `client` | Typed RPC client, in-process composition | `core` (structural seam avoids `http`) | `http`, `data` at runtime (both `devDependencies` only) |
| `router` | Owned matcher/history/search/loader core; SSR-time and pre-hydration route resolution | `core`, `schema` | any TanStack package |
| `react` | `definePage`; binds `@kwiva/router`'s authoring layer onto the TanStack Router **engine** (reclassified, ADR-0024); TanStack Query-backed data hooks | `core` (drop — F-PKG-01), `router`, `schema`, `client` (as `devDependency` only, per Rule 2) | — |
| `ui` | Design system (Mantine 9, Phosphor, TanStack Table v9), `configureTheme` (renamed) | `core` | `data` (drop — F-PKG-01) |
| `cli` | `defineCommand`, `make:*` generators, `kwiva dev/build/check/db/preview`, convention lint gates | effectively all `@kwiva/*` | — (top of the graph) |
| `testing` | `withApp` harness, `defineFactory` (or re-export, pending F-DX-04) | `core` (drop — F-PKG-01), `config` (drop — F-PKG-01), `data`, `http`, `client` | — |
| `events` *(Mn)* | `defineEvent`, outbox delivery | `core`, `data` | `queue` (queue depends on events, not the reverse) |
| `queue` *(Mn)* | `defineJob`, dispatch/retry | `core`, `events` | — |
| `services` *(Mn)* | `defineService` | `core` | everything else — services are meant to be composed by controllers/jobs, not the reverse |
| `mcp` *(Mn)* | `defineMcpTool` | `core`, `data`, `http` | — |
| `studio` *(Mn)* | `defineStudioScreen`, generated admin UI | `react`, `ui`, `data` | — (heaviest future consumer of `ui`; see §5) |

## 3. Engines vs. References (corrected table, post-ADR-0024)

| Engine (hidden, real npm dependency, wrapped by exactly one package) | Owning package |
|---|---|
| `nitropack` / `h3` | `http` |
| `drizzle-orm`, `bun:sqlite` | `data` |
| `better-auth`, `@better-auth/*` | `auth` |
| `@tanstack/react-query`, `@tanstack/query-core` | `react` |
| `@tanstack/react-router`, `@tanstack/router-core` | `react` *(moved here from References — see file 02, ADR-0024)* |
| `@logtape/*` | `core` |
| `@clack/*` | `cli` |
| `valibot`, `@standard-schema/spec` | `schema` |
| `@mantine/*`, TanStack Table v9, Phosphor icons | `ui` |

| Reference (inspiration only, genuinely zero dependency) | Package it inspires |
|---|---|
| Laravel Eloquent (app shape, `config/` folder, console/queue/events grammar) | `data`, `config`, `cli`, `events`/`queue` |
| Elysia (chainable controller/middleware ergonomics) | `http` |
| Vite+/VoidZero (toolchain shape) | build tooling generally |
| TanStack Router's *typed-params/file-routing ergonomics specifically* (the parts `@kwiva/router` reimplements itself: matcher, search validation, codegen) | `router` |

Note the last row: even after ADR-0024 moves the *engine* (the actual
running package) into the Engines table, TanStack Router's *API shape*
remains a legitimate Reference for `@kwiva/router`'s own from-scratch
matcher/codegen — these are not contradictory once the split is written
down explicitly (this is exactly the documentation gap file 02
identifies: the *engine* and the *reference* were conflated into one ADR
line when they need two).

## 4. `defineX` placement (final, post-audit)

Supersedes ADR-0019's original table for the six rows that changed:

| Construct | Final package | Change from ADR-0019 |
|---|---|---|
| `defineApp` | `http` | ADR corrected to match existing code (F-DX-01) |
| `definePolicy` / `defineGate` | `http` | Moved from `core` — needs `RequestContext` |
| `defineModule` / `definePlugin` | **New: a thin `@kwiva/core`-adjacent registration surface, or `cli`** (open question, §6) | Was `core`; `core`'s leaf status makes a full plugin *runtime* registration surface awkward there |
| `defineTask` | `http` | New — didn't exist; placed alongside `defineController`/`defineMiddleware` |
| `defineFactory` | `data` (re-exported from `testing` for ergonomics) | Moved from `testing`, matching ADR-0019 and the `src/database/**` file-placement convention (F-DX-04) |
| `defineMigration` | *(removed from the `defineX` table — migrations are generated SQL, not an authored factory)* | F-DX-05 |

All other rows are unchanged from ADR-0019 and already match the code
(file 01's "7 of 18 match exactly" tally).

## 5. `@kwiva/ui`'s file structure, ahead of `@kwiva/studio`

Target shape (to land before Studio scaffolding begins, per Roadmap Phase
5): split the current 2-file package into a structure proportionate to its
actual responsibility, following `@kwiva/http`'s subdirectory precedent:

```
packages/ui/src/
  index.ts            # public barrel only — re-exports, no implementation
  theme/
    configure-theme.ts # renamed from defineTheme (Rule 6)
    defaults.ts
  provider/
    kwiva-provider.tsx # Mantine provider + color-scheme init
  data-table/
    data-table.tsx     # TanStack Table v9 wrapper
```

This is a structural prediction, not a mandate to over-engineer today —
the exact subdirectory names should be settled when Phase 5 actually
starts, once it's clear what Studio's generated screens actually need from
`@kwiva/ui`. The point locked in now is *that* it splits before Studio
lands, not the literal folder names.

## 6. Open architecture decisions (not resolved by this review — surfaced,
   not silently assumed)

These are genuine open questions the existing ADR set does not answer, and
which no amount of re-reading the current code will resolve, because the
code for them doesn't exist yet:

1. **Queue/event-bus engine.** No ADR names a backing engine for
   `@kwiva/queue`'s job dispatch or `@kwiva/events`'s outbox delivery, the
   way ADR-0002 names Nitro or ADR-0009 names Better Auth. This needs its
   own ADR before Milestone work on `events`/`queue` begins (candidates
   worth evaluating on their own merits, not prescribed here: a
   Bun-native/SQLite-backed outbox consistent with `data`'s existing
   `bun:sqlite` engine, vs. a pluggable-backend design from day one). This
   review deliberately does not pick one — that decision needs its own
   ADR process, not a line in a refactoring plan.
2. **`defineModule`/`definePlugin`'s actual registration mechanism.**
   Unlike the other `defineX` gaps, this one isn't just "which package" —
   it's "what does a module actually *do* at boot time." A module that can
   register models, controllers, jobs, and CLI commands simultaneously
   needs either (a) `@kwiva/http`'s `defineApp` boot sequence to accept a
   `modules: [...]` option and fan registration out to the right
   package's registry, or (b) a genuinely new, thin coordination package.
   Recommendation for whoever picks this up: prototype option (a) first —
   `defineApp` already composes config/models/http/middleware/providers
   (per its own header comment), so a `modules` option may be a natural
   extension rather than a new package. This should become its own ADR
   once prototyped, not decided in the abstract here.
3. **MCP tool surface's transport/protocol commitments.** `@kwiva/mcp` is a
   stub with a `core`/`data`/`http` dependency shape already declared but
   no ADR yet describing how `defineMcpTool`-declared tools get exposed
   (an HTTP endpoint `@kwiva/http` mounts? a separate stdio process the CLI
   spawns? both?). Flagged as open, not assumed.

## 7. What does *not* change

Worth stating explicitly, since a review this detailed can otherwise read
as "everything is wrong": the following architectural decisions are sound
as-is and this review found no reason to touch them:

- The 17-package layout and its overall dependency direction.
- `@kwiva/core` and `@kwiva/schema` as dependency-free leaves.
- The `defineX` signature shape (options-in, instance-out, no implicit
  side effects) — consistently applied everywhere it's used.
- The Model IR's frozen/additive-only contract mechanism.
- `@kwiva/client`'s structural-seam design.
- `@kwiva/data`'s Eloquent-parity testing approach.
- The overall Engines/References split as a *concept* — only two rows
  (TanStack Router's real package vs. its API shape) needed re-sorting.
