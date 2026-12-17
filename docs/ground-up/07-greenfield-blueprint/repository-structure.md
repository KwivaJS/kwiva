# Repository structure (greenfield)

> The monorepo as it should be organized. Adapts the current layout rather than
> replacing it: the existing top-level structure is already conventional.

```
kwivajs/
├─ packages/
│  ├─ core/            contracts + kernel
│  ├─ http/            HTTP engine
│  ├─ data/            ORM + database
│  ├─ auth/
│  ├─ events/
│  ├─ jobs/
│  ├─ jobs-pg-boss/    adapter
│  ├─ mail/
│  ├─ mail-resend/     adapter
│  ├─ storage/
│  ├─ mcp/
│  ├─ panel/
│  ├─ client/
│  ├─ ui/
│  ├─ ui-kit/
│  ├─ workflows/       optional, deferred
│  ├─ testing/
│  └─ cli/
├─ examples/
│  ├─ minimal/         new: the 20-line HTTP app
│  ├─ api/             JSON + validation + controllers
│  ├─ modular/         modules + DI + ORM
│  └─ saas/            full stack: auth, jobs, panel, client
├─ test/
│  └─ functionality/   cross-package gates
├─ bench/
│  ��─ kwiva/           the existing framework benchmark
│  └─ compare/         cross-framework harness (moved in-repo for reproducibility)
├─ scripts/            workspace, ci, api-reference, verify
├─ docs/
│  ├─ framework/       existing spec (kept, reconciled)
│  └─ ground-up/       this independent analysis
├─ engineering/        prior readiness work (kept)
├─ .changeset/
├─ package.json
├─ tsconfig.json
└─ AGENTS.md
```

## Per-package layout

```
packages/<name>/
├─ src/
│  ├─ <domain>/
│  │  ├─ *.ts
│  │  └─ tests
│  ├─ index.ts          app-facing barrel
│  ├─ internal.ts       advanced/internal subpath (optional)
│  └─ <subpath>.ts      declared entry points only
├─ package.json         exports: ".", explicit subpaths
├─ tsconfig.json
└─ README.md
```

## Changes from today

| Change                             | Reason                                                    |
| ---------------------------------- | --------------------------------------------------------- |
| `examples/minimal` added           | Prove the lightweight altitude is real.                   |
| `bench/compare` moved in-repo      | Reproducible cross-framework numbers.                     |
| Subpath exports become intentional | Stop exporting internals from root barrels.               |
| `testing` loses boot orchestration | Boot belongs to the kernel.                               |
| `workflows` optional/deferred      | One durable engine in v1.                                 |
| No new `app` package               | The kernel stays in core (see `package-architecture.md`). |

## Tooling

Bun workspaces, the `kwiva` CLI for dev/build/test, `scripts/workspace.ts` for
per-package loops, `scripts/ci-validate.ts` for the full gate. No extra
orchestrator.
