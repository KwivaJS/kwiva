# ADR-UI-019 — HTTP and application lifecycle integration

Status: Accepted

## Context

`createPagesController` registers one Elysia GET route per page pattern plus
`/*`, all pointing at the same handler, which re-matches with the owned
matcher. Rendering returns a `Response` directly. Headers are staged both by
`@kwivajs/http` and by `render/scoped-request.ts`. Negotiation is a substring
check on `Accept` with no `Vary`.

## Problem

How should pages integrate with the HTTP pipeline without duplicating it?

## Constraints

Pages must ride the same middleware/error pipeline as controllers; the owned
matcher must decide page precedence; the HTTP package owns compression,
security headers, cookies and the server.

## Considered options

1. Per-pattern registration (current).
2. One mount point: the owned matcher decides, with explicit page-vs-RPC precedence.
3. Pages as separate Elysia plugins per page.

## Decision

Option 2. Define precedence explicitly (RPC routes win over pages by default;
a page can claim a path only if no RPC route matches). The controller mounts a
single entry that normalizes the pathname, matches the tree, and executes.
Content negotiation parses `Accept` properly and every response emits
`Vary: Accept`. Response headers have one staging owner: the HTTP pipeline;
the renderer returns headers on the Response instead of re-staging them.

## Rationale

One matcher, one precedence rule, one header path. The current double match is
both a correctness and a performance cost.

## Consequences

- No route-table duplication.
- Cache-safe negotiation.
- Fewer divergence points between UI and HTTP.

## Rejected alternatives

1 (current ambiguity), 3 (more route registration).

## Migration implications

Behavior change only for apps relying on Elysia's implicit precedence; documented and gated by tests.
