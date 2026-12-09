---
"@kwiva/core": minor
"@kwiva/http": patch
---

Add the typed service accessor and ambient app context. `loadService(Factory)`
and non-throwing `maybeLoadService(Factory)` resolve boot-instantiated services
by factory identity, inferring the return type from the factory; services are
bound to their const name by discovery or `createKernel({ services })`.
`runWithContext()` / `currentContext()` provide a lexical, async-safe app
context, installed by the HTTP pipeline around middleware, hooks, resolvers and
handlers. `AppContext`, `RequestContext` and `Kernel` now carry a `ServiceBag`
generic; `ServicesOf<typeof factories>` infers the whole bag.
