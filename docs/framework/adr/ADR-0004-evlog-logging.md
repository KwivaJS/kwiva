---
title: ADR-0004 — evlog as the logging engine
status: Accepted
date: 2026-09-19
scope: @kwivajs/core
---

# ADR-0004 — evlog as the logging engine

## Context

Framework runtime code and application code both need structured, leveled
logging with low overhead, context propagation across requests and jobs, and
sink configuration that lives in one place. Logs are a runtime contract: they
must be consistent across every `@kwivajs/*` package and configurable per app.

## Decision

`@kwivajs/core` owns the logger. The logger is built on **evlog** as the logging
core: structured output, leveled severity, child loggers bound to request or
job context, and field redaction. Apps declare sinks (and their formats) through
the `defineApp` configuration rather than at call sites. Framework packages emit
events through `@kwivajs/core`'s logger exclusively; logging behavior is
discoverable, consistent, and swappable in one place. evlog is imported only
inside `@kwivajs/core`.

## Rationale

- One logger for the whole process means request IDs, task contexts, and error
  correlation line up across framework and app frames.
- Structured output by default keeps production logs machine-readable, while
  dev-friendly formatting is a sink choice, not a code path.
- Redaction and level configuration at the app level prevent secrets and verbose
  debug fields from reaching sinks unintentionally.

## Consequences

- Every `@kwivajs/*` package logs through `@kwivajs/core`; runtime code attaches the
  active request or job context to child loggers.
- Apps tune levels, formats, and destinations in `defineApp` config.
- The framework's operational baseline (logging, metrics hooks, error framing)
  is uniform across all engines and features.
