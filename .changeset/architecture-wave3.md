---
"@kwiva/core": minor
"@kwiva/testing": minor
---

Wave 3 of the architecture redesign: `createKernel()` in core is the single
additive composition entry point. It loads config, applies host-injected config
sections, discovers units, instantiates services, honors the previously inert
`AppDefinition` state/decorate/resolve/macros fields, and exposes an
ownership-based `dispose()`. `bootAppFromRoot` now composes through the kernel
and exposes it on `BootedRoot`, so CLI dev and `withApp` share one composition
path.
