---
"@kwiva/auth": patch
---

R1: reorganize the flat source into domain folders (`config/`, `session/`,
`middleware/`, `login/`, `policy/`, `gate/`, `controller/`, `client/`) and
remove the unused `@kwiva/data` dependency. Public barrel unchanged.
