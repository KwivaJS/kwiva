# 07 — Islands, Serialization and Hydration

## 1. Island architecture (verified)

`islands/define-island.ts`:

```ts
defineIsland(Component, { name, hydrate?: "load"|"idle"|"visible"|"never", defaultProps })
renderIsland(island, props) → <div data-kwiva-island={name}
                                   data-kwiva-hydrate={strategy}
                                   data-kwiva-props={devalue.stringify(props)}>
                                 <Component {...props}/>
                               </div>
```

`islands/hydrate.ts`:

- Scans `[data-kwiva-island]` under a root.
- Skips markers already owned, nested inside an owned island, or unregistered.
- `never` markers are server-rendered but never hydrated.
- `load` hydrates immediately; `idle` via `requestIdleCallback`; `visible` via
  `IntersectionObserver`.
- Each island becomes its own `hydrateRoot`.
- `disposeIslands()` unmounts roots and disconnects observers.

Strengths: identity marker, prop round-trip with devalue, nested-island guard,
disposal, strategies implemented without inventing React APIs.

Weaknesses:

1. **Not integrated with the app root.** `hydrateApp` hydrates `#root` as one
   React tree; `hydrateIslands` hydrates subtrees inside it as separate roots.
   If both run, the same DOM is owned twice. There is no dev warning, no
   ownership registry shared with the root, and the generated client entry
   only calls `hydrateApp` (`cli/server/build.ts:81`), so islands are
   effectively dead code in generated apps.
2. **Island boundaries are DOM containers, not React boundaries.** State and
   context cannot flow between the root tree and an island, and an island
   cannot participate in the root's event system.
3. **Props are duplicated.** They appear in the HTML attribute and (for page
   components) in the seed. Large props double the payload.
4. **Deserialization errors are silent.** `parseProps` returns `{}` on
   failure, guaranteeing a mismatch instead of reporting it.
5. **No interaction-triggered hydration.** React 19's `hydrateRoot` does not
   expose a per-interaction trigger; implementing one would need event
   replay or a wrapper, which is not present.

## 2. Hydration strategies

| Strategy                | Practical with React 19.3.1                      | Implemented                  |
| ----------------------- | ------------------------------------------------ | ---------------------------- |
| Full app hydration      | yes (`hydrateRoot`)                              | yes                          |
| Per-island eager        | yes                                              | yes (`load`)                 |
| Idle / visible          | orchestration around `hydrateRoot`               | yes                          |
| Never                   | skip hydration                                   | yes                          |
| Interaction-triggered   | requires replay or selective boundary            | no                           |
| Selective (React's own) | yes, React prioritizes boundaries on interaction | implicitly in full hydration |
| Lazy data hydration     | yes via Suspense + dehydrated cache              | no                           |

The distinction is important: React already does selective hydration inside a single `hydrateRoot` (it prioritizes Suspense boundaries on interaction). Kwiva's islands are _separate roots_, which is a different, coarser mechanism.

## 3. Serialization (`serializeSeed` / devalue)

Supported by devalue: strings, numbers, booleans, null, undefined, arrays,
plain objects, Dates, BigInt, Maps, Sets, RegExp, URL, URLSearchParams, Errors
(as serialized values), cyclic references, and custom reducers registered with
the API. Not supported without a reducer: functions, symbols, class instances,
React elements. `devalue.stringify` throws on unsupported values.

Kwiva's usage:

- `serializeSeed` = JSON wrapper `{__devalue: stringify(seed)}` with `<`,
  U+2028, U+2029 escaped.
- `parseSeed` accepts the wrapper or a legacy plain record.
- Islands use bare `stringify` in an attribute.

Security analysis:

- Script injection: `<` escaped → `</script>` cannot appear. U+2028/2029
  escaped. Safe.
- Attribute injection: React escapes attribute values when rendering
  `data-kwiva-props`. Safe.
- Prototype pollution: `devalue.parse` reconstructs plain objects; no merge
  into `Object.prototype` is performed by Kwiva. Safe as used.
- Payload size: unbounded. A large loader result is embedded twice (seed and
  history snapshot) and can exceed browser history quotas.
- Versioning: seed `version: 2` is optional and not checked by `parseSeed`.
- Deserialization errors: `parseSeed` throws for invalid wrappers; islands
  swallow.
- Sensitive data: the session is serialized; server-only ctx fields are not
  (props are whatever the loader returned). No redaction.

Recommended envelope split:

1. **Seed** (document): route identity, params, search, head, session view
   (allowlisted), per-route data, dehydrated query state.
2. **Envelope** (soft visit): the same minus document-only fields.
3. **Island props**: only when islands are used, and only for markers outside
   the app root.

One serializer (devalue) is fine; the envelope shapes should be purpose-specific,
not one bag.

## 4. Hydration correctness

- Server and client render the same component tree through `composeTree`, and
  the client reuses the server's layout chain. Good.
- Mismatch sources found: random values/Date in render; locale-dependent
  formatting; browser-only branches (`typeof window`); search state (always
  `{}` initially); island double hydration; stale meta accumulation (not a
  hydration mismatch, but a DOM inconsistency).
- No mismatch detection: `hydrateRoot` without `onRecoverableError`; errors go
  to React's console only.
- Recovery: React falls back to client rendering for a mismatched subtree; the
  app has no error document if the root itself fails.
- Duplicate hydration: possible only through the island path (C2).

## 5. Island architecture decision

**Recommendation: make full-root hydration the canonical and only integrated
model; keep islands as an explicitly opt-in advanced export, with a hard
ownership guard.**

Rationale:

- The app already hydrates the whole document; islands add a second root model
  with no wiring and a double-hydration hazard.
- React 19's selective hydration already covers the main benefit (interactive
  boundaries prioritized) without extra roots.
- Removing islands would break the documented public API; keeping them as an
  opt-in with a guard (dev error when a marker exists inside a hydrated root;
  `hydrateIslands` refuses to run after `hydrateApp`) preserves compatibility
  while making the default safe.
- If a future use case (static content with tiny interactive widgets) demands
  true islands, the package should then make islands the _only_ model for that
  entry, not a mix.

Alternative rejected: switch the framework to islands-only. It contradicts
the existing router/hydration design and React's strengths, and would require
reimplementing layout composition per island.

## 6. Findings

Critical: double hydration model (C2).
High: island props duplication; silent deserialization failure; no
`onRecoverableError`; session serialization (shared with report 12).
Medium: unbounded seed/history payload; seed version not validated.
