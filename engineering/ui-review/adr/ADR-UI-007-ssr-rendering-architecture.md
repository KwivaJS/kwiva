# ADR-UI-007 — SSR rendering architecture

Status: Accepted

## Context

`@kwivajs/ui` renders pages with React 19.3.1 (`react-dom/server`, Bun build) through `renderRoute`. The document is composed as strings around the React body. Query discovery renders the tree up to four times for buffered documents.

## Problem

Which SSR architecture to own long-term: buffered, streaming, static, or a mix, and where the boundaries of each are?

## Constraints

React is the renderer (ADR-UI-001); Bun-native runtime; status and headers must be correct; no second rendering engine.

## Considered options

1. Buffered-only (simple, slow TTFB, no Suspense streaming).
2. Streaming-only (best TTFB, harder status/error handling).
3. Buffered by default, streaming opt-in per route, static generation deferred.

## Decision

Option 3. Buffered rendering is the default and correctness baseline; streaming is opt-in until ADR-UI-008's error contract lands, then it becomes the default for routes that declare Suspense boundaries. Query discovery is replaced by a single render pass with Suspense-aware flushing, or by explicit prefetch. Static generation remains deferred.

## Rationale

Correctness first: status cannot change after the shell. Streaming is already real (Fizz), so the remaining work is narrow. Four render passes per request are not acceptable at production scale.

## Consequences

- One render path, two transport modes.
- `onError` is always wired to the app logger.
- Request abort is threaded into the render.

## Rejected alternatives

Buffered-only (loses the implemented streaming), streaming-only (premature), RSC (out of scope).

## Migration implications

None at the API level; `stream: true` keeps working, buffered behavior becomes faster.
