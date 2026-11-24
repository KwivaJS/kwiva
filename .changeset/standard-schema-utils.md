---
"@kwiva/core": minor
"@kwiva/mcp": patch
---

Seal `@standard-schema/utils` in `@kwiva/core`, re-export `getDotPath` and
`SchemaError`, and use the official issue-path helper in `issuesToFields`.
`@kwiva/mcp` now folds Standard Schema issues through the core seam instead of
its own path formatter.
