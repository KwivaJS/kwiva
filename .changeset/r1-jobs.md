---
"@kwiva/jobs": patch
---

R1: reorganize the flat source into domain folders (`job/`, `queue/`,
`worker/`, `schedule/`, `batch/`, `failed/`, `middleware/`, `events/`,
`config/`, `testing/`) and remove the unused `@kwiva/data` dependency. Public
barrel unchanged.
