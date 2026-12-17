# Subagent prompts (Wave 1)

> The exact prompts dispatched to the implementation agents. Kept in the docs so
> the process is reproducible and reviewable.

## Common preamble

```
You are implementing part of the Kwiva greenfield reconstruction in the repository
C:\Users\MartinsDevSpace\Desktop\projects\2026\10\kwivajs.

Read first:
- docs/ground-up/11-implementation/README.md
- docs/ground-up/11-implementation/file-ownership.md
- your wave spec (docs/ground-up/11-implementation/wave-1-*.md)
- the design docs referenced by your spec

Hard rules:
- Own ONLY the paths assigned to you. Do not edit any other file.
- Never run destructive git commands.
- Never delete or weaken an existing test to make your change pass.
- No new dependency.
- Files ≤400 lines, functions ≤80 lines.
- No engine types in public signatures.
- Run the package tests and typecheck before reporting.
- Report using the output contract in file-ownership.md.
```

## Agent H (HTTP engine)

```
Implement Wave 1 HTTP engine (docs/ground-up/11-implementation/wave-1-http.md).

Ownership: packages/http/src/** only.

Context:
- The current HTTP package delegates routing and serving to Elysia and layers the
  Kwiva pipeline in beforeHandle (packages/http/src/server/mount.ts).
- The target is a Bun-native engine: packages/http/src/engine/{router,context,
  chain,pipeline,server,responses,errors}.ts.
- Keep defineController/defineContract/defineRoute/manifest public behavior.
- Bridge the existing boot to the new engine; remove getElysia or make it a
  migration error and report it.

Acceptance: the full existing http test suite stays green, new router/context/
chain tests pass, and a ping benchmark is recorded before/after.
```

## Agent K (kernel/runtime/DI)

```
Implement Wave 1 kernel foundations (docs/ground-up/11-implementation/wave-1-kernel.md).

Ownership: packages/core/src/** only.

This wave is ADDITIVE: do not modify existing exports or behavior. Add:
- context/scope.ts (composite RuntimeScope ALS),
- app/resources.ts (resource stack, aggregated disposal),
- app/providers/{define-provider,graph,scope}.ts (typed DI, lifetimes, cycle paths),
- app/lifecycle.ts (state machine).

Acceptance: existing core tests unchanged and green; new tests cover cycle paths,
module visibility errors, disposal aggregation, idempotent close, nested scopes;
record the composite-vs-separate ALS micro-benchmark.
```

## Agent D (data security)

```
Fix the REST and tenant-safety defects in @kwivajs/data
(docs/ground-up/11-implementation/wave-1-data.md).

Ownership: packages/data/src/** only.

Fixes: field→column mapping, comparison operators, grouped multi-value filters,
relation filter validation, scoped meta.total, select array, tenant-scoped upsert,
dead import. Each fix needs a regression test that fails before and passes after.

Do not touch relation loading or migration code in this wave.
```

## Integrator (me)

After the agents report:

1. Review each diff against the wave spec.
2. Apply cross-package edits (package.json, barrels, gates).
3. Run `bun run ci`.
4. Re-run the cross-framework benchmark.
5. Update `docs/ground-up/11-implementation/README.md` status and the technical
   debt register.
