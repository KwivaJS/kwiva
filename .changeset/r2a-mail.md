---
"@kwiva/mail": minor
---

R2a: add `validateMailConfig` so `src/config/mail.ts` is validated at boot
(transport enum + non-empty default sender) before `setMailConfig`.
