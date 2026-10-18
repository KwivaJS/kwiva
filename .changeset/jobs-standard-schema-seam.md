---
"@kwiva/jobs": patch
---

Loosen the job `input` schema seam to `validate(value: unknown): unknown` (the
same structural `StandardSchema` contract `@kwiva/http` uses). Real schemas
pin their own result unions — valibot's `StandardIssue.path` is wider than the
shape-only `StandardIssue` — so the previous signature made them unassignable.
`validateJobInput` narrows the result and still raises `ValidationError`.
