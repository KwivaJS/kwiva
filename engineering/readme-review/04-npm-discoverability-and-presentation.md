# 04 — npm discoverability and presentation

## How package READMEs are consumed

Each `packages/*/README.md` is the npm landing page for that package, so it must
stand alone: a reader arriving from npm may not know Kwiva or the repository
layout.

Rules applied:

- **Absolute links for documentation.** Every package README links to
  `https://kwiva.js.org` and to specific docset pages through absolute
  `https://github.com/KwivaJS/kwiva/blob/main/...` URLs.
- **No reliance on repository-relative links** for anything essential. A
  `../jobs`-style sibling link appears only where it still resolves on GitHub;
  the npm-relevant information is repeated in prose.
- **No Mermaid in package READMEs.** npm does not render Mermaid; the only
  diagram lives in the root README.
- **No GitHub-only syntax** (`<details>`-dependent content, alerts, footnotes) in
  package READMEs.
- **Plain tables and closed code fences**, short lines for narrow npm layouts.
- **Package-specific opening paragraph** so search results and npm pages make
  sense without the root README.

## Badges

None were added. The repository has no CI workflow file, no declared license
and no sponsor account, so version/download/license/CI badges would either be
unverifiable or misleading. Once those exist, the recommended set is: npm
version, npm weekly downloads, license and docs.

## Descriptions

All 22 manifest `description` fields were reviewed. They are accurate and
consistent ("Kwiva — <purpose>"), but each one is a capability list rather than
an outcome. Recommendations only (manifests were not modified):

| Package         | Current description                                 | Suggested                                                                        |
| --------------- | --------------------------------------------------- | -------------------------------------------------------------------------------- |
| `@kwivajs/http` | "Elysia server, route engine, pipeline, WebSocket." | "HTTP server, typed controllers and contracts, WebSocket and OpenAPI for Kwiva." |
| `@kwivajs/data` | "defineModel, fluent typed query builder…"          | "Typed models, query builder, migrations and Postgres search for Kwiva."         |
| others          | capability lists                                    | keep the "Kwiva —" prefix and lead with the user-facing capability               |

Every description still contains a third-party engine name for a few packages
(`http`, `storage`, `workflows`, `mail-resend`, `jobs-pg-boss`), which is a
remaining gap because manifest changes were out of scope.

## Keywords

No `keywords` field exists in any package manifest. Recommended (not applied):
`kwiva`, `bun`, `typescript`, `framework`, plus per-package terms such as
`http`, `orm`, `migrations`, `auth`, `ssr`, `jobs`, `workflows`, `mcp`, `mail`,
`storage`, `testing`, `cli`, `i18n`, `audit`, `notifications`, `panel`,
`ui-kit`.

## Cross-linking

- Root README links every package README and the reference app.
- Package READMEs name companion packages in "How it fits" without building a
  link network.
- Documentation links are canonical (docs site first, repository docs second).

## Discoverability recommendations

1. Add `keywords` and a `funding` field when manifests are next touched.
2. Add a LICENSE before adding license badges.
3. Publish the updated READMEs for `@kwivajs/mail` and `@kwivajs/mail-resend`
   at the next release so npm matches the repository.
