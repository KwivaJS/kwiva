# 03 — Package README strategy

## Shared structure

Every `packages/*/README.md` uses the same skeleton, adapted per package:

1. `# @kwivajs/<name>` and one sentence of purpose.
2. A short paragraph or two: what the package does, what it seals, how it fits.
3. `## Install` with the exact `bun add` command (`-d` for `@kwivajs/testing`
   and `@kwivajs/cli`).
4. `## Requirements` only when there is something real to say (Postgres, peer
   dependencies, a worker).
5. `## Quick start` with the smallest verified example from the package's own
   documented API.
6. `## What you get` (or capability sections) with the package's verified
   features, reframed as benefits.
7. Configuration, testing or integration sections where the package has them.
8. `## How it fits` with verified `@kwivajs/*` dependency or interop statements.
9. `## Maturity` for pre-1.0 packages (panel, ui-kit, jobs-pg-boss,
   mail-resend); stable packages say "Stable framework package (`1.0.0`)".
10. `## Documentation` with absolute links to `kwiva.js.org` and specific docset
    pages.

## Decisions

- **No export inventories.** Per the owner's instruction, "Main exports" lists
  are removed from package READMEs. `docs/framework/api-reference.md` is the
  single generated source of truth for the public surface.
- **No third-party names in prose.** Engines are described by role. Package
  names, API identifiers, config keys and env keys are preserved because they
  are the contract. Peer-dependency install commands in `@kwivajs/storage`
  necessarily name the provider SDK packages; they are commands, not
  positioning.
- **Verified dependency statements only.** Every "depends on" sentence was
  checked against the manifests; incorrect drafts were corrected before
  finishing (ui, auth, events, http, data).
- **Package-specific voice.** Sections are chosen by concern: `@kwivajs/data`
  leads with the query builder, `@kwivajs/auth` with config and policies,
  `@kwivajs/workflows` with durability, `@kwivajs/i18n` with catalogs. No two
  READMEs are identical.
- **Maturity is explicit.** Pre-1.0 packages carry a blockquote warning and are
  never described as stable. Adapters say they are optional.
- **Short is allowed.** `@kwivajs/audit` and the adapters are deliberately
  concise; small packages get honest short READMEs instead of filler.
- **npm-safe links.** Package READMEs avoid repository-relative links; every
  cross-package link is either a local npm-page-friendly absolute URL to the
  repository or a plain package mention. `../jobs`-style links are kept only
  where the published README context still resolves them on GitHub; the npm
  page uses absolute documentation links instead.

## Special treatment

| Package                 | Why                                                                 |
| ----------------------- | ------------------------------------------------------------------- |
| `@kwivajs/panel`        | Previously 10 lines; rewritten from verified exports and CLI docs.  |
| `@kwivajs/ui-kit`       | Previously 10 lines; rewritten from the verified barrel surface.    |
| `@kwivajs/jobs-pg-boss` | Adapter; engine-specific options trimmed to what README users need. |
| `@kwivajs/mail-resend`  | Adapter; config-selected usage leads, direct construction follows.  |
| `@kwivajs/audit`        | Small package; concise README without irrelevant boilerplate.       |
