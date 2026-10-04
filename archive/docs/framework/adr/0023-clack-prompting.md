# ADR-0023 — Clack-Powered Interactive Prompting

**Status**: Accepted (accepted at Batch B004; previously `PROPOSED` in `04-architecture-decision-register.md` of the kwiva-plan bundle)
**Context**: `adr/0011-cli-first-dx.md` requires "interactive prompts when args omitted" and `engineering/01-cli.md` describes `kwiva new`, `make:*`, `doctor`, and `upgrade --dry-run` as needing rich terminal UX (progress bars, styled tables, did-you-mean suggestions). No prompt library is named.
**Decision**: `@kwiva/cli` performs interactive prompting through **Clack** (`@clack/core` + `@clack/prompts`) — CLI-only, never a dependency of any other `@kwiva/*` package. `prompt.ts` wraps Clack so a swap touches one file; UI shaping stays behind Kwiva's own surface. Clack's headless/styled split (core vs prompts) matches Kwiva's owned-high-level-API-over-primitive-core pattern.
**Consequences**:
- Non-interactive/CI behavior (auto-fallback when stdin is not a TTY) must agree with Kwiva's own `--json`/`--no-color`/`CI=true` semantics — verified as an explicit B004 acceptance criterion (fail fast, never hang).
- Colors only in TTY, `NO_COLOR` respected (ADR-0011), styled errors with did-you-mean suggestions.
- `@clack/core` remains as a lower-level escape hatch if a custom prompt shape is ever needed.

**Related**: ADR-0011 (CLI-first DX), ADR-0021 (oxc toolchain), `docs/framework/engineering/01-cli.md`.