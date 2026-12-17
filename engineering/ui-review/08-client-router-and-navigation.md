# 08 — Client Router and Navigation

## 1. Router runtime (verified)

State lives in `NavigatedTree` (`navigation/hydration.ts:241-310`):

- `pageState` (React state), mirrored in `stateRef` for synchronous reads.
- `visit` function (`createVisit`) recreated when pages/tree/events change.
- `router` object (`createRouter`) exposing `visit`, `reload`, `back`, `on`,
  `abort`, `block`.
- `blockers` set, `pagesRef`/`layoutsRef` for lazily loaded modules.
- `useHistoryRestore` owns popstate.

Navigation lifecycle (event-based, not a state machine):

```
start → (blocked) | (abort) | (error) | finish
       plus cache-hit / prefetch / restore signals
```

`RouterEvents` is a small typed emitter with listener isolation. The
`RouterTimeline` records events in a bounded array for devtools.

Strengths: monotonic visit id, AbortController for superseded visits,
in-flight dedupe, cache with stale/gc windows, redirect following with a cap,
local boundaries, scroll restoration, focus/announce, optional view
transitions.

Weaknesses:

1. **No explicit state machine.** Status is inferred by observers
   (`useNavigation`), not owned. There is no `redirecting`, `committing`,
   `cancelled` or `prefetching` state, and no transition validation.
2. **`useNavigation` is wrong after a visit.** `isNavigating` is
   `status === "loading" || status === "finished"`; since status stays
   `"finished"`, it reports navigation forever (`hooks.ts:203-210`).
3. **`start` is emitted before blockers**, so the UI shows loading for a
   blocked navigation that never happens.
4. **Popstate bypasses blockers** and has two paths (snapshot restore with no
   fetch, replacing visit otherwise).
5. **`reload()` re-visits the current URL with `replace: true`**, which bypasses
   the route cache only if the entry is stale; it does not invalidate.
6. **No navigation-level cancellation surface for the caller**: `visit`
   returns a promise that resolves after commit; `abort()` cancels the active
   visit only.
7. **Errors degrade to a full page reload** (`window.location.assign`), which
   loses client state; acceptable as a last resort but hides failures.
8. **Pending boundary timer** is cleared in `finally`, good; but a pending
   render is published even if a later visit supersedes it between timer fire
   and commit? The timer checks `visitId === sequence` at fire time. Fine.

## 2. Navigation behavior

| Feature                      | Status                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| Programmatic (`useNavigate`) | yes, typed via register                                                                           |
| Declarative (`Link`)         | yes                                                                                               |
| Relative navigation          | partially: `compileHref` patterns are absolute; `new URL(anchor, origin)` resolves relative hrefs |
| Dynamic params               | yes                                                                                               |
| Search updates               | yes via `search` object                                                                           |
| Hash navigation              | **dropped** on soft visits                                                                        |
| External navigation          | plain anchor (Link does not intercept different origin)                                           |
| Replace vs push              | yes                                                                                               |
| Back/forward                 | snapshot restore or replacing visit                                                               |
| Blockers                     | programmatic/`Link` visits only                                                                   |
| Unsaved changes              | blocker API exists                                                                                |
| Form submission              | no UI integration (pages are GET-only)                                                            |
| Cancellation                 | previous visit aborted                                                                            |

## 3. `Link`

Verified behavior:

- Renders a real `<a href>`.
- Intercepts only left-click without modifiers, `target` absent/`_self`,
  no `download`, no `rel=external`, same origin.
- Falls back to a normal anchor when there is no navigation context.
- Prefetch on hover/focus (function override, global prefetcher, or none).

Gaps: hash fragment dropped on soft visit; a missing required param leaves a
literal `:id` in the href; no active/pending state props (only user-provided
`aria-current`); `to` is required by types but the runtime tolerates an empty
value falling back to `href`/`#`.

## 4. Hooks

| Hook                                 | Assessment                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `useNavigate`                        | typed, stable callback; good                                                                                    |
| `useLocation`                        | context-based; good                                                                                             |
| `useParams`                          | context-based; generic cast is unchecked                                                                        |
| `useSearch`                          | re-validates; silently falls back to raw on invalid; initial `{}` bug                                           |
| `useMatch`                           | raw pattern match against pathname; does not verify the pattern is a route                                      |
| `useNavigation`                      | coarse and incorrect after finish                                                                               |
| `useBlocker`                         | effect re-registers when the blocker identity changes (inline function → every render); not honored on popstate |
| `usePage` / `useRoute` / `useRouter` | fine; `usePage` returns the whole context including `router`/`tree`                                             |

Subscription behavior is sound (context + local state, cleanup on unmount).
No stale-closure issues were found thanks to `stateRef`.

## 5. Recommended state machine

```
idle
 ├─ visit(url) ─► matching? ─► blocked ─► idle
 │                 │
 │                 ├─ pending (pendingMs timer) ─► loading
 │                 ├─ cache hit ─► committing
 │                 └─ fetching ─► loading ─► committed | redirecting | failed
 ├─ redirecting ─► (follow, max N) ─► loading
 └─ popstate ─► restoring ─► committed | loading(replace)
```

States: `idle`, `matching`, `blocked`, `loading` (with `pending` substate),
`redirecting`, `committing`, `committed`, `failed`, `cancelled`, `restoring`.
Transitions are validated in one reducer; events are derived from transitions
instead of being the source of truth. `useNavigation` reads the state.

## 6. Critical findings

- Blockers bypassed on back/forward.
- `useNavigation` misreports progress.
- Hash dropped.
- 404 client entry crash (shared with report 06).
- History snapshot payloads (shared with report 09).
