---
title: ADR-0128 — Component gallery is the conformance harness
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0128 — Component gallery is the conformance harness

## Context

The kit must prove a lot at once: every component in every state, both
themes, three densities, LTR/RTL, keyboard paths, axe cleanliness and strict
reference parity. Unit tests alone cannot show that a sheet looks like the
reference or that a disabled state exists. The plan makes the gallery the
single place where all of that is rendered and reviewed.

## Decision

D1 — The component gallery (`kwiva ui:gallery`) is the conformance harness,
not a demo site. It is a required gate.

D2 — The gallery renders every component in every state (empty, loading,
error, disabled), both themes, three densities and LTR/RTL.

D3 — It includes the reference parity screens. Parity is reviewed screen by
screen against the reference anatomy; only registered deviations are allowed.

D4 — The gallery produces the axe report, the keyboard/tab-order checks and
the visual snapshots consumed by the gates, including the new
`ui-kit-gallery.test.ts`.

D5 — A component that cannot be shown in the gallery is not done.

## Consequences

Positive: one review surface for visual, accessibility and parity work; gaps
become visible early; snapshots catch drift.

Trade-offs: the gallery grows with the component count and is a real build
cost; visual snapshots need maintenance; parity review is partly manual.

## Alternatives considered

- Per-component unit tests only. Rejected: cannot judge anatomy or parity.
- A separate external docs site. Rejected: another app to keep in sync.
- Manual QA before release. Rejected: too late, as U-R7 records.

## References

- [UI kit plan §2.4 Strict reference parity contract](../../features/ui-kit.md#24-strict-reference-parity-contract)
- [UI kit plan §8 Verification](../../features/ui-kit.md#8-verification)
- [ADR-0123](ADR-0123-nexora-derived-token-contract.md),
  [ADR-0131](ADR-0131-wcag-22-aa-build-gate.md)
- Verification: U-08, U-09, U-10, U-16
