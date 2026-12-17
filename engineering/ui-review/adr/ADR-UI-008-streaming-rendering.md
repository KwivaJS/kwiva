# ADR-UI-008 — Streaming rendering

Status: Accepted

## Context

`render/stream.ts` wraps `renderToReadableStream`: prologue (with early seed), pump of React chunks, epilogue. No backpressure, mid-stream errors swallowed, no abort, status fixed before render.

## Problem

Define a stream contract that is correct under slow clients, errors after the shell, and client disconnects.

## Constraints

Fizz API on Bun; no custom renderer; HTTP status is immutable once the shell is sent.

## Considered options

1. Current best-effort pump.
2. Backpressure-aware pull pump + abort propagation + explicit post-shell error contract.
3. Fully buffer before sending (no streaming).

## Decision

Option 2. The wrapper exposes a `ReadableStream` with a `pull`-driven pump honoring the consumer's desired size; `cancel` aborts React's reader and signals the request abort controller; `onError` is mandatory from the controller and logged; the status is decided before the shell; post-shell errors rely on React's in-document retry script plus the route `ErrorBoundary`, and the epilogue is always appended.

## Rationale

This keeps Fizz's behavior and fixes only the wrapper's lifecycle. Buffering would discard the streaming benefit.

## Consequences

- Memory bounded by the consumer's pace.
- Disconnects stop work.
- The status rule is explicit and testable.

## Rejected alternatives

1 (leaks memory, hides errors), 3 (slow TTFB).

## Migration implications

None; `streamPage` signature unchanged, semantics tightened.
