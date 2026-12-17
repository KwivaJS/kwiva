# 02 — Root README information architecture

> **Note:** the final `README.md` is the owner's merged draft (the two supplied
> versions combined). It follows this IA with these headings: What is Kwiva?,
> Why Kwiva?, What you can build, Features and capabilities, A developer
> experience designed to stay out of your way, Requirements, Get started in
> seconds, See how simple it is, Application structure, Architecture,
> Performance and benchmarking, The Kwiva package ecosystem, Documentation,
> Example application, Development and contribution, Versioning and releases,
> Community and support, License.

## Implemented structure

`README.md` is organized around the developer journey, not around the package
list:

1. **Hero** — name, lead line, one-paragraph definition, canonical links
   (docs, specification, reference app, GitHub).
2. **What is Kwiva?** — runtime, language, philosophy, architecture and
   audience in four bullets plus one sentence on intended use cases.
3. **Why Kwiva?** — six distinct differentiators: Bun-native execution,
   convention-based discovery, sealed engines, acyclic graph, end-to-end
   TypeScript, coverage beyond the request.
4. **What ships in the box** — grouped capability map: application foundation,
   HTTP and APIs, data and persistence, auth and security, full-stack UI,
   background work, integrations, tooling.
5. **How the architecture fits** — one small Mermaid diagram (application code
   → `@kwivajs/*` packages → sealed engines) plus the ownership rules. It
   deliberately does not reproduce the full dependency graph.
6. **Requirements** — the verified Bun floor, the TypeScript statement (scaffold
   pins its own version; framework builds with TS 6), optional Postgres, optional
   integrations, and the absence of an OS-specific requirement.
7. **Quick start** — the verified scaffold sequence plus the other scaffold
   scripts, and what `kwiva new` creates.
8. **Your first Kwiva application** (adopted from the owner's final draft:
   `defineApp`, one controller, one client call).
9. **Project structure** — the actual scaffold tree from
   `packages/cli/src/commands/scaffold-files.ts` (corrected: `src/bootstrap/app.ts`,
   no root `bootstrap/server.ts`), followed by the fuller conventional tree.
10. **Packages** — all 22 packages with one-line purposes, grouped by table
    order; adapters and pre-1.0 packages marked.
11. **Documentation** — grouped as Start here / Build / Operate and reference,
    every link verified to an existing file.
12. **Examples** — the reference application.
13. **Development** — workspace commands, the CI pipeline and the gate table.
14. **Versioning and releases** — changesets, independent semver, `workspace:*`
    rewriting.
15. **Contributing** — links to `AGENTS.md`, the engineering standard, the hard
    rules, the issue tracker.
16. **Support** — docs, issues, GitHub; honest funding guidance (no sponsor
    account exists).
17. **License** — stated honestly: no license declared yet.

## Design decisions

- **No badges.** No CI workflow, license or sponsor metadata exists, and npm
  badges per package would be decorative in the root README. Only verified
  links are used.
- **One diagram.** It shows the architecture idea (sealed engines under
  framework packages), not the package graph.
- **No duplication of the docset.** Sections summarize and link; the detailed
  contracts stay in `docs/framework/`.
- **Absolute canonical URLs for cross-repo targets** (`kwiva.js.org`,
  `github.com/KwivaJS/kwiva`), repository-relative links for local docs.
- **Rendering safety.** Standard Markdown, no GitHub-only syntax in sections
  that may be mirrored to npm.
- **Honest status.** Pre-1.0 panel and ui-kit are marked `0.x` in the package
  table rather than presented as stable.
