# ADR-UI-010 — Islands architecture

Status: Accepted

## Context

`defineIsland`/`renderIsland` mark server-rendered subtrees with `data-kwiva-island`; `hydrateIslands` creates one `hydrateRoot` per marker with load/idle/visible/never strategies. `hydrateApp` hydrates `#root` as one React tree. The generated entry never calls `hydrateIslands`, and mixing both would double-own DOM.

## Problem

Are islands foundational, optional, or removed?

## Constraints

React 19 already does selective hydration inside one root; islands are separate roots; the public API exists and cannot be removed within the major.

## Considered options

1. Islands foundational (replace the app root).
2. Islands optional and exclusive (never mixed).
3. Islands removed at the next major.

## Decision

Option 2 now, with option 3 as the planned next-major outcome if no exclusive-mode use case materializes. Full-root hydration is canonical. `hydrateIslands` refuses to run when a root hydration has happened on the same document, and `hydrateApp` warns in development when `[data-kwiva-island]` markers exist inside `#root`. Islands keep their strategies and become an explicitly documented mode for static documents with small interactive widgets.

## Rationale

React's own selective hydration covers the common case; separate roots are only justified when there is no app root. Making the mix impossible removes the double-hydration hazard without breaking the API.

## Consequences

- One owner per document.
- Island props are not duplicated with seed data in exclusive mode.
- The generated entry uses `hydrateApp` only.

## Rejected alternatives

1 (fights React), 3 (breaking within a major).

## Migration implications

Developers mixing both get a dev error now and a hard error at the next major; exclusive users are unaffected.
