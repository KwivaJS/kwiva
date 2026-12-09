---
"@kwiva/cli": minor
---

Modernize the Kwiva Framework CLI presentation.

- Add a compact **Kwiva Framework** banner on command discovery, honoring JSON,
  quiet, no-ansi, non-TTY, nested, and MCP-safe output.
- Source `CLI_VERSION` from `@kwiva/cli/package.json`, print
  `Kwiva Framework v<version>`, and support `kwiva version`, `kwiva --version`,
  `kwiva -V`, `--version --json`, `--version --quiet`, and `kwiva about --json`.
- Add safe color handling (`NO_COLOR`, `FORCE_COLOR`, `TERM=dumb`,
  `--no-ansi`, TTY/JSON/quiet), styled help, namespace-grouped command listing,
  and public `renderBanner`.
- Keep `formatCommandList` / `formatCommandHelp` plain-text defaults and
  `CommandIO` unchanged.
