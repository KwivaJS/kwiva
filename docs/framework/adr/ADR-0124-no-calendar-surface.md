---
title: ADR-0124 — No calendar surface
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0124 — No calendar surface

## Context

The reference ships a calendar route, a calendar nav item, a calendar view
and a date-picker popover built on a calendar engine. Kwiva deliberately
drops that surface: dates are entered in forms and filters, not browsed as a
calendar, and a calendar engine would add a dependency, a component family, a
field, a view and a nav item that the product does not need. Accidental
reintroduction is a recorded risk (U-R9).

## Decision

D1 — There is no calendar engine. `react-day-picker` (or any equivalent) is
not a dependency.

D2 — There is no `Calendar` component, no `CalendarView`, no calendar field,
no calendar page and no calendar nav item.

D3 — `Date`, `Time` and `DateTime` fields are styled native
`<input type="date|datetime-local|time">` controls.

D4 — `DateRange` uses presets plus two native date inputs inside the
reference-shaped popover. The trigger keeps its reference anatomy; the
popover content does not contain a calendar.

D5 — The view engines are table, board, timeline, gallery and split
(ADR-0125). Calendar is not a sixth view.

D6 — U-03 (dependency + source scan) is the CI guard against reintroduction.

## Consequences

Positive: one less engine, one less component family and one less field;
native inputs bring platform accessibility and locale formatting for free;
the bundle stays smaller.

Trade-offs: range selection is less visual than a calendar grid; native input
styling differs per browser, so the kit styles what it can and accepts the
rest; a future calendar would need a superseding ADR.

## Alternatives considered

- Keep the reference calendar. Rejected: it is not a Kwiva product surface.
- Build a custom calendar. Rejected: the same cost with less maturity.
- Adopt a third-party date-picker engine. Rejected: a new sealed engine for a
  surface we do not want.

## References

- [UI kit plan §0 Product boundary](../../features/ui-kit.md#0-product-boundary)
- [UI kit plan §2.2 What is deliberately changed](../../features/ui-kit.md#22-what-is-deliberately-changed)
- [UI kit plan §4.3 Form fields](../../features/ui-kit.md#43-form-fields)
- [ADR-0125](ADR-0125-five-view-engines.md)
- Verification: U-03
