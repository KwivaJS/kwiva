---
"@kwiva/client": patch
---

R1: move the client config into `config/` and the route-tree types into
`route-types.ts`, and add the `hooks/` domain barrel. Removes the unused
`@kwiva/auth` and `elysia` dependencies. Public barrel unchanged.
