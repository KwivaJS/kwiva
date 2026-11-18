---
"@kwiva/core": patch
---

R1: group the package into domain folders and decompose the oversized
`define-app`/`config`/model modules. Adds the shared `escapeHtml` and
Standard-Schema helpers (`validateStandard`, `issuesToFields`). No app-facing
API break.
