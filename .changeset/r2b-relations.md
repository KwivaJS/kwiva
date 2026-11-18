---
"@kwiva/core": minor
"@kwiva/data": minor
---

R2b Wave 1: relations depth. Core gains the `hasOneThrough` / `hasManyThrough`
and `morphTo` / `morphMany` / `morphToMany` relation kinds plus
`throughModel` / `morphName` / `firstKey` / `secondKey` on
`RelationDefinition` (additive). `@kwiva/data` loads them batched — one read
on the through table and one on the target (never N+1) — and resolves morph
owners per row. DDL generation emits nullable `{relation}_id` +
`{relation}_type` columns for `morphTo`, typed as `{relation}Id` /
`{relation}Type`.
