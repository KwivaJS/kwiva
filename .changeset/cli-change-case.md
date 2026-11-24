---
"@kwiva/cli": patch
---

Delegate `make:*` generator case conversion to `change-case`, sealed in
`@kwiva/cli`. Public CLI exports are unchanged; `toSnakeCase` in `@kwiva/core`
remains untouched because it is part of the frozen model IR.
