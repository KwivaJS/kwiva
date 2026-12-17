# ADR-UI-009 — Document and head management

Status: Accepted

## Context

The document is a hard-coded string shell; head fields are normalized by a shared module (`head-fields.ts`), merged from layouts + page (`head-merge.ts`), rendered server-side (`renderHead`), and applied client-side by a DOM twin (`navigation/head.ts`). Metadata accumulates across visits; layout head is static.

## Problem

How to make document and metadata composable, deduplicated, and consistent across SSR and soft navigation without adopting a head engine?

## Constraints

No new engine without an ADR; streaming requires metadata before the shell; the server and client must stay in sync.

## Considered options

1. Keep the string shell + ad-hoc merge.
2. Adopt `@unhead/react` (documented alternative).
3. Own a `Document` contract + `HeadCollector` with dedupe and a shared field model.

## Decision

Option 3. `HeadCollector` merges layout and page heads root→deepest with last-wins dedupe by `name`/`property`/`rel`, supports a title template and removal entries, and serializes to a canonical field list consumed by both `renderHead` and the DOM applier. The client applier removes tags that the new head no longer declares (tracked by a data attribute). `Document` becomes a contract (config object first; component form uncertain) controlling `lang`, body attributes, prologue/epilogue, asset hints, and a custom head suffix. URL policy rejects protocol-relative URLs.

## Rationale

The metadata model is small enough to own; adopting an engine would add a seal without a clear win. A canonical field list is the only way to keep the two renderers from drifting.

## Consequences

- Duplicate meta tags disappear.
- Stale tags are removed on navigation.
- Layouts can derive head from params/data.
- Custom documents become possible.

## Rejected alternatives

1 (current defects), 2 (engine + ADR + no dedupe guarantee by itself).

## Migration implications

`PageHead` stays; added optional fields (`remove`, `titleTemplate`). `renderDocument` options stay backward compatible.
