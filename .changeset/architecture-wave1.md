---
"@kwiva/core": minor
"@kwiva/http": minor
"@kwiva/auth": minor
"@kwiva/client": minor
"@kwiva/testing": minor
"@kwiva/cli": patch
---

Wave 1 of the architecture redesign: one canonical error contract in core
(`ERROR_STATUS`, `statusForCode`, `codeForStatus`, `normalizeError`) consumed by
http and client; one transport-parameterized pipeline path for auto-REST routes
with an opt-in `permission` ability enforced through an AppContext checker
(`installPermissionChecker`); declarative route permissions on `RouteOptions`;
and one shared config-section application path used by both the CLI dev path
and the test boot seam.
