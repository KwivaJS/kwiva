---
"@kwiva/core": minor
---

Add Laravel-shaped helpers as explicit imports (ADR-0023): predicates and
control flow (`blank`, `filled`, `value`, `withValue`, `tap`, `transform`,
`when`, `retry`, `rescue`, `throwIf`, `throwUnless`), ambient `env`/`config`
(with `provideConfig` ALS scope), `auth`/`request`, `now`/`today`,
`abort`/`abortIf`/`abortUnless`, logger-backed `dump`/`dd`/`info`, and the
dot-notation `dataGet`/`dataSet`/`dataFill`/`dataForget`/`dataHas`/`head`/`last`.
Add `collect()` and a curated, value-oriented `Collection` with the Enumerable
methods native JS cannot express. New subpaths: `@kwiva/core/helpers` and
`@kwiva/core/collection`. No globals, no new dependencies.
