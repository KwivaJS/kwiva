---
title: ADR-0132 — Internal event bus and discovered listeners
status: Accepted
date: 2026-12-01
scope: @kwivajs/core, @kwivajs/events, @kwivajs/cli, @kwivajs/testing
---

# ADR-0132 — Internal event bus and discovered listeners

## Context

`@kwivajs/events` shipped `defineEvent` (const identity, per-event subscriber
registry) and `createEventBus`, an optional catalog/middleware builder that app
code had to instantiate and populate by hand (for example the helpdesk
`ticket-event-bus.ts`). Listeners were declared with `defineListener` and
subscribed at import time, which forced composition roots to side-effect import
every listener module. Listeners had no `AppContext`, so examples built an
ad-hoc context bridge. Laravel's `Dispatcher`, `EventServiceProvider` and
`DiscoverEvents` show a different shape: one dispatcher owned by the framework,
listeners discovered from `app/Listeners`, registration derived from a
`Listeners` scan plus explicit config, and handler methods resolved through the
container. Kwiva cannot use container resolution or globals (ADR-0009,
ADR-0023), but can adopt the ownership and discovery shape.

## Decision

### D1 — One framework-internal bus

The host installs exactly one bus from `src/config/events.ts` via
`installEventBus()` inside `applyConfigSections`. `getEventBus()` is the only
way app code reaches it (through explicit helpers). `createEventBus` remains an
exported builder for advanced/tests use but is no longer an app-facing seam and
is documented as deprecated. Registration of events into the catalog is
automatic: `mountEventUnits` registers each discovered event under
`defineEvent({ name })` or its const name.

### D2 — `src/app/listeners/` is a discovered unit kind

`listeners` joins `UnitKind` / `DEFAULT_FOLDERS` / `UnitRegistry` in core, with
an additive `AppDefinition.listeners` array. `defineListener` and
`defineSubscriber` become inert at definition: they expose an `attach(bus,
{ ctx, name })` method that the kernel calls through an injected `mountUnits`
hook after the app context (including services) is ready. Additional listener
folders come from `src/config/events.ts` `discover` and are scanned with a
wildcard-capable helper. No side-effect imports remain in examples.

### D3 — Context, patterns, ordering, defer

Mounting supplies `ListenerContext` (`name`, `event`, `ctx`, `logger`, `bus`,
`attempt`). Handlers keep the payload as the first argument, so existing
`handle(data)` functions still work. Listeners may target an event, a catalog
name, or a `*` pattern. Subscriptions carry `priority` (highest first) and
`once`. The bus adds `defer(callback, names?)` with Laravel's discard-on-error
semantics and `onPattern` for wildcard delivery.

### D4 — Queue and transaction seams are injected

`@kwivajs/events` never imports `@kwivajs/data` or `@kwivajs/jobs`. `setTransactionHook`
and `setListenerQueueDriver` are injected by the host layer; without them,
after-commit delivery is immediate and `queue` keeps the prior in-process
`afterResponse` retry behavior. This preserves the acyclic package graph
(ADR-0009) and the engine seals (ADR-0001–0004).

### D5 — Explicit helpers only

Free helpers (`emit`, `emitIf`, `emitUnless`, `emitUntil`, `listen`,
`listenPattern`, `eventBus`, `defer`, `eventList`) are exported from
`@kwivajs/events` and imported explicitly. ADR-0023's no-globals decision stays;
only its defer list is amended for event helpers. `dispatch` remains owned by
`@kwivajs/jobs`, and HTTP broadcasting stays in `@kwivajs/http` as
`broadcastEvent` / `emitAndBroadcast`.

### D6 — Compatibility

The barrel surface is additive-only: no export is removed. `createEventBus`,
`defineListener`'s `queue` metadata, and the event fakes keep their names;
fakes gain bus recording and scoped `fakeFor`. Const-name identity (ADR-0009)
and the frozen model IR are unchanged.

## Consequences

- Listener files move to `src/app/listeners/`; `make:listener` writes there.
- Composition roots that bypass `createKernel` must call `installEventBus()` and
  `mountEventUnits()` themselves, or attach a listener explicitly.
- Tests can use `fakeEvents()` / `fakeFor()` to capture helper-driven emissions.
- Wildcard listeners only fire for bus emissions (including helpers), not for
  direct `event.emit()` calls, because catalog names live on the bus.

**Related**: ADR-0009, ADR-0013, ADR-0023, ADR-0024, ADR-0025.
