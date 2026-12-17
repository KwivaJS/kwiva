# 06 — Writing style and presentation guide

## Voice

Kwiva writes like a senior engineer explaining a system to a peer: direct,
specific, confident without superlatives. The framework is one product across
all packages, so the root README sets the voice and package READMEs inherit it
while staying specific to their concern.

## Rules

**Do**

- Lead with what the developer gets, then how it works.
- Use short paragraphs (1–3 sentences) and one idea per bullet.
- Prefer concrete nouns: "the sealed HTTP engine", "a fresh database per test
  file", "the `defineX` factory".
- Use active voice and present tense ("Kwiva discovers", "the adapter reads").
- Show a verified example before an abstract explanation.
- Mark maturity honestly (`0.x` packages say so).
- Link to the authoritative doc instead of duplicating it.

**Don't**

- Don't name third-party frameworks, libraries or engines in prose.
- Don't claim speed, completeness, production-readiness or unlimited
  scalability without scope and evidence.
- Don't repeat a benefit in different words across sections.
- Don't use decorative emoji or badges that don't resolve.
- Don't paste an export inventory; the generated API reference owns it.
- Don't write a README that only says "see the documentation".

## Terminology (fixed)

| Term              | Use                                                                  |
| ----------------- | -------------------------------------------------------------------- |
| Kwiva             | The framework. Never "KwivaJS" in prose (the scope is `@kwivajs/*`). |
| `@kwivajs/*`      | Published package scope.                                             |
| `defineX`         | Any app-facing factory (`defineModel`, `definePage`, …).             |
| engine            | A sealed underlying implementation, described by role.               |
| kernel            | `@kwivajs/core`.                                                     |
| boot seam         | The shared startup path (`bootAppFromRoot`).                         |
| app / application | The developer's product.                                             |
| unit              | A discovered framework construct.                                    |
| scaffold          | The output of `kwiva new`.                                           |

## Markdown conventions

- One `#` heading per file, matching the package name.
- Sentence-case `##` headings; no skipped heading levels.
- Fenced code blocks with a language identifier (`ts`, `tsx`, `bash`, `text`,
  `sh`).
- Tables only for comparison or inventories; keep cells short.
- Mermaid only in the root README (npm does not render it in package pages).
- Links use descriptive labels, not "here" or bare URLs in prose.
- Absolute URLs for cross-repository targets.

## Length targets

| Document         | Target                       |
| ---------------- | ---------------------------- |
| Root README      | 250–350 lines                |
| Package README   | 60–90 lines                  |
| Pre-1.0 packages | 40–70 lines                  |
| Reports          | as long as needed, no filler |
