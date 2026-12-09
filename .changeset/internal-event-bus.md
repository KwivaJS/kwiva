---
"@kwiva/events": minor
"@kwiva/core": minor
"@kwiva/cli": minor
"@kwiva/testing": minor
---

Deep event-handling refactor (ADR-0132): one framework-internal bus installed
from `src/config/events.ts`; `src/app/listeners/` is a discovered unit kind and
`defineListener` is inert until the kernel mounts it with an `AppContext`.
Events gain catalog names, per-event middleware, after-commit delivery,
priority/`once` subscriptions, `emitMany` and introspection. The bus adds
wildcard listeners, `defer()`, fakes and an injected transaction/queue seam.
Explicit helpers (`emit`, `emitIf`, `emitUnless`, `emitUntil`, `listen`,
`listenPattern`, `eventBus`, `eventList`, `defer`) and stronger fakes
(`assertEmittedTimes`, `assertListening`, `fakeFor`, `resetEvents`) are exported.
`make:listener` now writes to `src/app/listeners/`.
