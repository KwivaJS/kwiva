---
"@kwiva/data": minor
---

R2b Wave 1: model attribute pipeline. Models accept `casts` (`json`, `array`,
`date`, `dateTime`, `bigint`, scalars), `accessors` (enumerable getters, visible
in `toJSON`), `mutators` (run before write casts), `observe()` bundles of
lifecycle hooks, and `globalScopes` applied to reads, counts, and writes with a
`withoutGlobalScopes()` escape hatch. Casts are runtime-only; the model IR
stays unchanged.
