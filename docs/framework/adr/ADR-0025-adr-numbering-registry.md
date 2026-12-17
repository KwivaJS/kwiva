---
title: ADR-0025 — ADR numbering registry
status: Accepted
date: 2026-11-28
---

# ADR-0025 — ADR numbering registry

## Context

ADR-0001 through ADR-0024 exist as files in this directory. Several proposed
plans claimed the next numbers: `docs/integrations/cloudflare.md` reserved
ADR-0025–ADR-0037, `docs/plans/modules.md` proposed ADR-0038/ADR-0039, and
the Studio, Admin, CMS, Cloud, AI builder, Vercel, and Bun-host plans used
placeholder labels or asked for "the next free block". Continuing this way
would let two plans publish the same number.

## Decision

ADR numbers are allocated once, here. ADR-0025 is this decision. The following
contiguous blocks are reserved; a plan may use any number in its block, but it
must not claim a number from another block. The labels inside planning tables
(such as `Cloud ADR 4`) remain local planning labels and are not ADR numbers.

| Block             | Owner                                                                                          | Decision slots |
| ----------------- | ---------------------------------------------------------------------------------------------- | -------------- |
| ADR-0001–ADR-0024 | Accepted framework ADRs                                                                        | 24             |
| ADR-0025          | This numbering registry                                                                        | 1              |
| ADR-0026–ADR-0038 | Cloudflare integration (`docs/integrations/cloudflare.md`)                                     | 13             |
| ADR-0039–ADR-0049 | Vercel integration (`docs/integrations/vercel.md`)                                             | 11             |
| ADR-0050–ADR-0065 | Cloud control plane (`docs/features/cloud.md`, `docs/features/cloud-platform-integrations.md`) | 16             |
| ADR-0066–ADR-0079 | Panel (`docs/features/panel.md`)                                                               | 14             |
| ADR-0080–ADR-0097 | CMS (`docs/features/cms.md`)                                                                   | 18             |
| ADR-0098–ADR-0107 | AI builder (`docs/features/ai-builder.md`)                                                     | 10             |
| ADR-0108–ADR-0109 | App feature modules (`docs/plans/modules.md`)                                                  | 2              |
| ADR-0110–ADR-0119 | Bun host (`docs/integrations/bun-host.md`)                                                     | 10             |
| ADR-0120–ADR-0131 | UI kit (`docs/features/ui-kit.md`)                                                             | 12             |
| ADR-0132          | Internal event bus and discovered listeners                                                    | 1              |
| ADR-0133–ADR-0135 | CLI application shell, terminal rendering engines, command bus (`docs/r1-r2-r3.md`, R4)        | 3              |
| ADR-0136–ADR-0137 | v1 release integrity: Elysia beta risk acceptance, app-owned DB + shutdown                     | 2              |
| ADR-0138          | Dependency injection model (boot singletons + per-request resolvers)                           | 1              |
| ADR-0139          | Public API standard and request-context contract                                               | 1              |
| ADR-0140          | OpenWorkflow durable workflows                                                                 | 1              |
| ADR-0141          | Better Auth as the sole auth engine in `@kwivajs/auth`                                         | 1              |
| ADR-0142–ADR-0149 | Framework parity Wave 2 (`docs/plans/framework-parity-adaptation.md`)                          | 8              |

The first unallocated number is ADR-0150. Add a new owner block by amending
this ADR before writing the new ADR file.

## Rules

- Numbers are documentation identifiers only. Implementation code never
  contains an ADR number as a runtime value, error code, or feature flag.
- A proposal may reserve a block before writing the ADR files, but a number is
  "accepted" only when its ADR file exists in this directory.
- Amendments to an accepted ADR keep that ADR's number and state the change in
  the body; they do not consume a new number unless a new decision is added.
- When a plan is superseded, its unused reserved numbers return to the pool
  only through an amendment to this ADR.

## Consequences

- Cloudflare proposals move from ADR-0025–ADR-0037 to ADR-0026–ADR-0038.
- Module proposals move from ADR-0038/ADR-0039 to ADR-0108/ADR-0109.
- The Studio block (ADR-0066–0073) and Admin block (ADR-0074–0079) are merged
  into a single Panel block (ADR-0066–ADR-0079) because both plans are
  superseded by `docs/features/panel.md`. This is an amendment under the
  supersession rule above, not a new decision.
- UI kit receives ADR-0120–ADR-0131; its plan is `docs/features/ui-kit.md`.
- All other plans refer to this registry instead of guessing a range.
- The framework README and every affected plan point to this ADR as the single
  allocation authority.
