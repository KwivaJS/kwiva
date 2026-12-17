# 05 — Technical example validation

## What was validated

Every code block in the rewritten READMEs was carried from the package's own
documented surface or checked statically against the current source:

| Check                       | Method                                                                                               | Result            |
| --------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------- |
| Import paths                | Compared with the package names and subpaths in `test/functionality/barrel-surface.snapshot.json`    | pass              |
| Exported identifiers used   | Present in the barrel snapshot for the owning package                                                | pass              |
| `defineX` factory names     | Present in the snapshot / generated API reference                                                    | pass              |
| MCP input example           | Rewritten to the verified `McpFieldMap` shape (`McpJsonField` accepts `type`, `required`)            | pass              |
| Dependency statements       | Checked against every `packages/*/package.json`; five incorrect drafts corrected                     | pass              |
| Postgres requirement claims | Checked against `@kwivajs/workflows` config docs (Postgres-only)                                     | pass              |
| Version requirements        | Bun `>= 1.4.0` in all manifests; scaffold pins TypeScript `^5.7.0`; framework builds TS 6            | pass              |
| Local links                 | Script resolved every relative Markdown link in 28 README/docset files                               | pass (0 broken)   |
| Generated API reference     | `bun run api:reference:check`                                                                        | pass — up to date |
| Quickstart commands         | Match `scaffoldFiles()` in `packages/cli/src/commands/scaffold-files.ts` and the `kwiva` command set | pass (static)     |

## What was not validated in this pass

- **Executing every snippet.** Snippets reference app-level context (`user`,
  `id`, `PostsService`, `send`, `draftEmail`) exactly as the pre-existing
  READMEs did; they are illustrative, not standalone. A fixture-based
  typecheck of each snippet is the recommended next step but was not run here.
- **Rerunning the scaffold probe.** `bun run verify:scaffold` was green earlier
  in this session. This pass changes only Markdown and reports, so it was not
  rerun.
- **Live URL checks.** Absolute links were not fetched during this pass; only
  local links were resolved.
- **npm rendering.** Not checked against a live npm page.

## Notes on examples kept from the original READMEs

The source READMEs were recently verified by the framework's own test suite
(helpdesk app and package tests). Examples were preserved rather than
reinvented; where a snippet could not be verified, it was removed (for example,
engine-specific option objects in the adapter READMEs).
