# ADR-UI-011 — Serialization format

Status: Accepted

## Context

Seeds and island props use `devalue`; the seed is wrapped as `{__devalue: string}` inside an inline script with `<`, U+2028/2029 escaped. Legacy JSON seeds are accepted. The session is serialized whole. No version/shape validation on read.

## Problem

What is serialized, in which envelope, with what guarantees and safety limits?

## Constraints

Must round-trip Dates, BigInt, undefined, Map/Set, cycles; must be XSS-safe in HTML; must not carry server-only secrets; must stay readable by the browser without a second library.

## Considered options

1. JSON only.
2. `devalue` for everything in one bag.
3. `devalue` as the value codec with purpose-specific, versioned envelopes and an allowlisted session view.

## Decision

Option 3. Envelopes: `HydrationSeed` (document), `EnvelopeV2` (soft visit), `IslandProps` (attribute). Each has a version and a validator. The session is replaced by `SessionView` (allowlisted, app-extendable). A size budget is enforced at serialization with a dev error and a production truncation policy (uncertain: truncate vs fail). Unsupported values fail before rendering by validating loader output against a serializable-type check.

## Rationale

devalue is the right codec; the problem is the envelope, not the codec. Separation prevents leaking server fields and makes each payload independently versioned.

## Consequences

- No raw session in the browser.
- Payload duplication removed (matches only).
- Clear failures for non-serializable loader output.

## Rejected alternatives

JSON-only (loses types), one bag (current leaks).

## Migration implications

Seeds keep `version: 2` and legacy fields on read for one major; `sessionView` defaults to id/userId/expiresAt/remember.
