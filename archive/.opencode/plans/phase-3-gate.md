# Phase 3 Verification Gate

Phase 3 is mostly documentation/decision work. Its gate is a review gate, not a command gate.

## Review requirements

### R12 (Queue/Event Engine ADR)
- [ ] ADR written in MADR format (Status/Context/Decision/Consequences)
- [ ] At least 2 candidate engines evaluated with genuine Considered Options
- [ ] ADR has a **second reviewer** who was not involved in writing it
- [ ] No foregone conclusion — the decision must be defensible from the evidence

### R13 (Mark CLI Generators Temporary)
- [ ] Diff review confirms 3 template functions have `// TEMPORARY` comments
- [ ] `AGENTS.md` updated with tracking entries
- [ ] Comments accurately reference the ADR and batch that will resolve them

### R14 (Correct AGENTS.md)
- [ ] The `no-engine-imports` line now states it's already implemented
- [ ] B013/ADR-0013 noted as origin, not as still-pending gate
- [ ] Diff review confirms accuracy against current `packages/cli/src/lint-rules.ts`

## No command gate

Phase 3 does not have a `bun test` gate because it's documentation-only. The review gate is sufficient.
