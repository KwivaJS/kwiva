# ADR-UI-012 — Hydration strategy

Status: Accepted

## Context

`hydrateApp` hydrates `#root` once. `hydrateIslands` creates per-marker roots. `hydrateRoot` is called without `onRecoverableError`. The initial state has `search: {}` and a pathname-only URL even when the address bar carries a query string.

## Problem

Which hydration model is canonical, and how are mismatches detected and recovered?

## Constraints

React 19 APIs only; no custom hydration engine; one owner per DOM subtree.

## Considered options

1. Root hydration only.
2. Islands only.
3. Both, user's choice (current, unsafe).
4. Root canonical + exclusive island mode + diagnostics.

## Decision

Option 4. One `hydrateRoot` per document in the standard model, with `onRecoverableError` reporting mismatches to the app logger and dev overlay. Initial state derives URL, params and search from the seed (which now carries them) and falls back to `window.location` when missing. Seed version and shape are validated. Island mode is exclusive (ADR-UI-010).

## Rationale

React's selective hydration is the correct primitive; separate roots are only for documents without an app root. Diagnostics turn silent mismatch into actionable errors.

## Consequences

- No double hydration.
- Mismatch reports become observable.
- `useSearch` is correct on first paint.

## Rejected alternatives

1 (loses island API), 2 (fights the router), 3 (current hazard).

## Migration implications

None for root users; island users must choose one mode per document.
