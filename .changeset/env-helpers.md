---
"@kwiva/core": minor
---

Additive env helpers for app-wide configuration: `env()` with no key now
returns the whole environment record (raw strings), enabling `env().VAR ||
"fixed"` in `src/config/*.ts`; the existing keyed `env("VAR", default)` keeps
Laravel-style coercion and is unchanged. New `envString("VAR", default)` reads
a raw string without coercion for string-typed config fields. Both are
exported from `@kwiva/core` and `@kwiva/core/helpers`.

`applyEnvOverrides` remains in place; config sections may read env directly,
with SECTION_KEY overrides applied afterward. `EnvRefs` still stores env var
names only, never literal secrets.

Runtime correction: a keyed `env("K")` with no default (or an explicit
`undefined` default) now yields `undefined` when the variable is unset; it
previously substituted `null`. `env("K", null)` still yields `null`, raw
`"null"` still coerces to `null`, and coercion of set values is unchanged.
