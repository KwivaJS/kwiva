# 07 — Final README validation

Validated on 2026-12-17 against the working tree. Only Markdown and report
files changed; no source, manifest, test or API file was modified.

## Content validation

| Check                                    | Method                                                                 | Result                                              |
| ---------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------- |
| Package names and versions               | Compared every manifest with the npm registry `latest` tag             | 22/22 match                                         |
| Package descriptions                     | Manifest vs registry                                                   | 22/22 match                                         |
| Dependency statements in READMEs         | Checked against `packages/*/package.json`                              | 5 drafts corrected (ui, auth, events, http, data)   |
| Config keys in examples                  | Checked against package source/docs                                    | pass (MCP input example corrected to `McpFieldMap`) |
| Version requirements                     | Bun `>= 1.4.0` in all manifests; scaffold TS `^5.7.0`; framework TS 6  | pass                                                |
| Maturity labels                          | 18 × `1.0.0`; panel/ui-kit `0.0.1`; jobs-pg-boss/mail-resend `0.1.0`   | pass                                                |
| No third-party framework names           | `grep` over `README.md` and `packages/*/README.md` for framework names | 0 matches                                           |
| No export inventories in package READMEs | Manual review                                                          | pass                                                |

## Link validation

- **Local links:** a script resolved every relative Markdown link in the root
  README, 22 package READMEs and the edited docset files — 0 broken.
- **External links sampled:** `https://kwiva.js.org` → 200, the GitHub
  repository → 200, GitHub Issues → 200.
- **`https://www.npmjs.com/org/kwivajs`** returned 403 to the checker and could
  not be verified; it was replaced with a published package URL
  (`https://www.npmjs.com/package/@kwivajs/core`), which is backed by a
  registry entry.

## Generated and architectural artifacts

- `bun run api:reference:check` → "api-reference: up to date."
- Barrel surface snapshot untouched (no source change).
- Engine-import, graph, size-budget and folder-convention gates untouched by
  this change set; `bun run ci` was not rerun because no executable file
  changed.

## npm compatibility

- Package READMEs use absolute documentation URLs, no Mermaid, no
  GitHub-only syntax, closed fences and short table cells.
- **Not checked:** rendering on a live npm page.
- Published package contents were inspected through registry metadata only;
  no tarball was downloaded and no package was published.

## Discrepancies discovered

| #   | Finding                                                                                                   | Status                                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Root README described a root `bootstrap/server.ts` that the scaffold no longer generates                  | Fixed (final README uses `src/bootstrap/app.ts`)                                                                                 |
| 2   | `06-package-map.md` said panel/ui-kit "do not exist yet" although both are published `0.0.1`              | Fixed                                                                                                                            |
| 3   | `06-package-map.md` Panel dependency row listed auth/events not in its manifest                           | Fixed                                                                                                                            |
| 4   | `@kwivajs/mcp` README imported a third-party schema library directly                                      | Fixed with the verified `McpFieldMap` shape                                                                                      |
| 5   | `@kwivajs/mail` and `@kwivajs/mail-resend` npm READMEs are older than the repository copies               | Recorded; resolved at the next release                                                                                           |
| 6   | No `LICENSE` file and no `license` field in any manifest                                                  | Recorded; documented honestly in READMEs                                                                                         |
| 7   | Scaffold-generated README links point at `github.com/kwivajs/kwivajs` (the repository is `KwivaJS/kwiva`) | Recorded; it is a source string in `packages/cli/src/commands/scaffold-files.ts`, not changed under the documentation-only scope |
| 8   | Several manifest descriptions still name engines                                                          | Recorded; manifests are out of scope                                                                                             |

## Remaining gaps

- 12 docset files outside the edited set still name a third-party framework
  (for example `docs/framework/11-server.md`, `12-ui.md` and several ADRs).
  They were outside the selected scope of this pass.
- No CI, license or sponsor metadata exists, so no badges were added.
- No `CONTRIBUTING.md` exists; the root README links `AGENTS.md` and the
  engineering standard instead.
- Full execution/typechecking of every illustrative snippet and a live npm
  render check remain outstanding (see `05-example-validation.md`).

## Files changed

- `README.md` (rewritten)
- 22 × `packages/*/README.md` (rewritten)
- `docs/framework/README.md`, `01-executive-summary.md`, `06-package-map.md`,
  `07-feature-catalog.md`, `08-use-cases.md`
- 8 reports under `engineering/readme-review/`
