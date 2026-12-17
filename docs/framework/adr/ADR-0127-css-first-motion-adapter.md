---
title: ADR-0127 — CSS first; motion only where necessary
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0127 — CSS first; motion only where necessary

## Context

The reference animates almost everything with a motion library. Most of those
animations are simple enter/exit, hover and press transitions that CSS handles
natively, and Base UI already exposes CSS hooks for enter/exit. A motion
dependency in every component would grow the bundle, make reduced-motion
handling inconsistent, and hide simple transitions behind JavaScript.

## Decision

D1 — CSS transitions are the default. Components use token durations and
easing: 150ms hover/press, 200ms popovers/sheets, 250ms page transitions.

D2 — Base UI enter/exit uses CSS `data-starting-style` and `data-ending-style`
transitions rather than a JavaScript animation library.

D3 — `motion` is sealed in `src/motion/motion-adapter.ts`, the only file
importing it, and is reserved for layout, shared-element and gesture work
that CSS cannot express.

D4 — Reduced motion is honored: transforms and staggered entrances are
disabled while the state change remains visible. The focus ring is never
removed.

D5 — A source scan plus a DOM assertion (U-17) prove the seal and the
reduced-motion behavior.

## Consequences

Positive: smaller bundle, fewer moving parts, consistent reduced-motion
behavior, and animations that degrade gracefully.

Trade-offs: complex layout animations are harder in CSS; the adapter is a
constrained API and may need more primitives later; reviewers must reject
unnecessary `motion` imports.

## Alternatives considered

- Use the motion library for every animation, as the reference does.
  Rejected: bundle cost and inconsistent reduced motion.
- No motion at all. Rejected: feedback and hierarchy suffer.
- Per-component CSS animation definitions. Rejected: drift in durations and
  easing.

## References

- [UI kit plan §3 Token contract](../../features/ui-kit.md#3-token-contract)
- [UI kit plan §3.1 Component rules](../../features/ui-kit.md#31-component-rules)
- [ADR-0120](ADR-0120-ui-kit-owns-the-design-system.md)
- Verification: U-17
