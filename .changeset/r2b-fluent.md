---
"@kwiva/data": minor
---

R2b Wave 1: fluent model surface. Instances gain `refresh`, `replicate`,
`loadMissing`, `associate`, and `dissociate`; builders gain `firstOrNew` and
`chunkById` (stable PK paging under concurrent writes). Both are exposed as
typed model statics and instance methods.
