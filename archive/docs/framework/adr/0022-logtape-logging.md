# ADR-0022 — LogTape-Backed Logging Foundation

**Status**: Accepted (accepted at Batch B003; previously `PROPOSED` in `04-architecture-decision-register.md` of the kwiva-plan bundle)
**Context**: `engineering/03-observability.md` fully specifies the *shape* of Kwiva's logging (structured JSON, `requestId`/`traceId` correlation, `logger.child({...})`, PII-discipline principle) but no logging library is named anywhere in the docset — yet `logger` is referenced as if it already exists in at least six docset files.
**Decision**: `@kwiva/core` exposes a `logger` wrapper implemented on **LogTape v2** (`@logtape/logtape`, `@logtape/pretty`, `@logtape/redaction` — the only non-`@kwiva/*` runtime dependencies `@kwiva/core` takes before Milestone 3). The docset's `(properties, message)` call order and `logger.child({...})` surface are preserved by a thin adapter; correlation scope rides LogTape's context-local storage; default redaction implements the PII-discipline principle.
**Consequences**:
- `@logtape/*` is a hidden engine (ADR-0016): app code and all other `@kwiva/*` packages import only `logger` from `@kwiva/core`.
- JSON sink emits the documented schema at top level (`ts`, `level`, `msg`, + requestId/traceId/spanId/route/method/status/durationMs/tenantId/userId).
- `@logtape/otel` is **not** wired here — that is Batch B027 (Milestone 3), once OTel span infrastructure exists.
- `@logtape/drizzle-orm` and `@logtape/elysia` integrations remain available for B0xx/B0xx without core changes.

**Related**: ADR-0014 (OTel observability), ADR-0016 (hidden engines), ADR-0013 (lint gates), `docs/framework/engineering/03-observability.md`.