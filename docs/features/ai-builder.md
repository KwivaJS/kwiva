# Kwiva AI Builder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Lovable-like prompt-to-app builder inside Kwiva Cloud that generates, explains, previews, reviews, exports, and iteratively edits real Kwiva source code while emitting only supported `defineX` factories, `kwiva make:*` generators, frozen model IR references, and gate-clean patches.

**Architecture:** Add ADR-gated `@kwivajs/ai` with a browser-safe root contract, a server orchestrator, a sealed LLM provider subpath, and an evaluation subpath. The builder never writes arbitrary source into an app. It produces a versioned, reviewable `AiPatch` artifact through a fixed plan → generate → validate → preview → approve → apply loop. Cloud C6 deploys validated patches as isolated Neon branches with Cloudflare-protected preview URLs. `@kwivajs/panel` remains the embedded app UI; the builder is a Cloud product.

**Tech Stack:** Bun 1.4.0, strict TypeScript, `@kwivajs/core` model IR, `@kwivajs/cli` generator registry (`planConstruct`/`writeConstruct`), `Bun.build({ files })` generated manifests, `@kwivajs/deploy` artifact contracts, Neon preview branches, Cloudflare Access-protected preview hostnames, `@kwivajs/mcp` deterministic tool catalog for app context, and functionality gates under `test/functionality/`.

**Spec:**

- `docs/features/cloud.md` (C0 foundations, C2 Neon, C3 Cloudflare, C6 builder hook)
- `docs/features/panel.md` (embedded UI boundary and generated Panel artifacts)
- `docs/features/ui-kit.md` (visual components used by generated Panel screens)
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md`
- `docs/framework/adr/ADR-0013-convention-based-assembly.md`
- `docs/framework/adr/ADR-0021-mcp-v2-engine.md`
- `docs/framework/07-feature-catalog.md`
- `packages/cli/src/make/{registry,generator,templates}.ts`

**Document map:** This file covers only the Lovable-like builder. See `docs/features/panel.md` for the opt-in embedded `/panel` UI, `docs/features/ui-kit.md` for its visual layer, `docs/features/panel.md` and `docs/features/cms.md` for separately installed app packages the builder may generate as reviewed patches, and `docs/features/cloud.md` for the hosted control plane that runs this builder.

**Audience and outcome:** This plan is for framework and platform maintainers. After implementing it, a user describes an app in Kwiva Cloud, receives a deterministic patch and a protected preview, edits it through follow-up prompts or visual anchors, reviews the diff, approves it, exports it to Git, and promotes it through the normal Cloud deployment pipeline.

## Global Constraints

- Runtime and package manager are Bun 1.4.0. Use `bun install`, `bun test`, and `bun x`.
- App code imports only `@kwivajs/*`. LLM SDKs, model-provider clients, and AI Gateway clients are imported only inside `@kwivajs/ai/providers`.
- There is no LLM, sampling, or model call anywhere in framework runtime code. ADR-0021 remains authoritative: model calls live in the Cloud-side builder service, not in `@kwivajs/mcp` or app surfaces.
- Every new app-facing construct ships a `defineX` factory and a `kwiva make:<construct>` generator. The const name is the identity and uses the required suffix.
- The `@kwivajs/*` dependency graph is strictly acyclic. `@kwivajs/core` has zero `@kwivajs/*` dependencies. No package depends on `@kwivajs/cli`.
- The model IR is frozen and additive-only. `MODEL_IR_VERSION` remains `1`. The builder consumes IR; it never edits it.
- Configuration uses one `defineConfig` file per section under `src/config/`, with file name equal to the section key. The builder may write `src/config/ai.ts`, but that file is a plain section, not a new factory class.
- Public barrel exports are additive-only. Existing symbols are never removed or renamed.
- New source files are at most 400 lines. New non-test functions are at most 80 lines. Baselines may only shrink.
- Every domain folder under `packages/*/src/` has an `index.ts`.
- Logging in framework runtime and Cloud service code goes through `@kwivajs/core`'s logger. Do not add ad-hoc `console.log`.
- Generated patches contain no credentials, connection strings, provider tokens, private keys, absolute local paths, raw production rows, or provider management calls.
- The builder cannot edit gates, baselines, lockfiles, framework package internals, CI configuration, secrets, or default-branch protection without a separate human-admin action.
- A generated change is not deployable until it passes the same validation as a human change: typecheck, tests, build, functionality gates, bundle scans, and preview smoke checks.
- Validation happens before preview creation. Explicit human approval is required before a builder change affects production and before any high-risk preview defined in section 6.4.
- `@kwivajs/ai` is ADR-gated. Do not create it before the AI ADRs and the resolved ADR numbers are recorded.

---

## 0. Product boundary

Kwiva AI Builder is a Cloud-hosted workspace. It is not embedded in a generated app and is not part of `/panel`.

The builder does not do the following:

- Replace `defineModel`, `defineController`, `definePage`, `defineMcpTool`, or any other `defineX` factory with raw file synthesis.
- Add an LLM or sampling call to framework runtime code.
- Edit the frozen model IR or bypass `MODEL_IR_VERSION`.
- Mutate CMS content schemas at runtime. CMS collections are code-first; the builder emits source patches for `defineCmsCollection`, `defineCmsBlock`, and related factories only.
- Install, activate, or execute CMS extensions. The builder may patch `defineCmsExtension` descriptors and extension config as reviewed source changes; a human approves package installation and enablement.
- Write provider credentials into app source, `wrangler.jsonc`, `neon.ts`, generated manifests, or audit diffs.
- Manage Neon or Cloudflare accounts directly. It calls `@kwivajs/deploy` and the Cloud C6 hook.
- Replace Git review. Export creates a branch or a patch; humans still review and merge.
- Turn Panel into a visual page builder. Panel remains opt-in generated UI with code-level overrides; the builder emits reviewed source patches only.

| Concern                                                                   | Owner                               | Document                  |
| ------------------------------------------------------------------------- | ----------------------------------- | ------------------------- |
| Opt-in embedded and curated back office                                   | `@kwivajs/panel`                    | `docs/features/panel.md`  |
| Visual components, icons, tokens, and view engines                        | `@kwivajs/ui-kit`                   | `docs/features/ui-kit.md` |
| Content authoring and delivery                                            | `@kwivajs/cms`                      | `docs/features/cms.md`    |
| Hosted projects, deployments, databases, domains, security, observability | `@kwivajs/cloud`, `@kwivajs/deploy` | `docs/features/cloud.md`  |
| Prompt-to-app generation and iterative patch workflow                     | `@kwivajs/ai`                       | This plan                 |

The builder consumes artifacts produced by the other plans: the generated app manifest, the Panel manifest when Panel is enabled, route-tree types, model IR descriptors, the CMS manifest when CMS is installed, and Cloud deployment records. It produces only reviewable patches and deployment requests.

## 1. Reading order

Read these before implementing a wave:

1. `docs/framework/adr/ADR-0009-definex-surface-covenant.md` for factory and engine-seal rules.
2. `docs/framework/adr/ADR-0013-convention-based-assembly.md` for config and default-folder conventions.
3. `docs/framework/adr/ADR-0021-mcp-v2-engine.md` for the no-LLM-in-framework rule.
4. `docs/framework/07-feature-catalog.md` and `packages/cli/src/make/` for generator names, folders, and suffixes.
5. `docs/features/panel.md` for Panel generated artifacts and descriptor generation targets.
6. `docs/features/ui-kit.md` for the visual components and icon names generated code may use.
7. `docs/features/cms.md` for CMS descriptor generation targets and the runtime-schema prohibition.
8. `docs/features/cloud.md` for the C6 preview and deploy contract.
9. The wave in section 7 that is being implemented.

## 2. Objective

Deliver these outcomes:

1. A user can start from a prompt and a template, then receive a working Kwiva app patch that passes all gates.
2. Every generated construct uses the documented `defineX` factory and default folder. New constructs ship with `make:` generators.
3. Every turn is reviewable: prompt, plan, context snapshot, patch, validation report, preview, approval, and export are retained as referenced artifacts.
4. Iterative edits can target a file, symbol, route, UI anchor, or screenshot region without editing unrelated files.
5. Secrets and production data never enter model context, patches, logs, traces, cache, or audit diffs.
6. A validated patch creates a Neon branch and a Cloudflare-protected preview URL through the Cloud C6 hook.
7. Production deployment requires explicit approval and reuses the normal Cloud promotion pipeline.
8. Git export creates a branch, patch, or pull request without bypassing branch protection or CI.
9. An evaluation harness gates every model, prompt, or provider change before release.

## 3. Current-state findings

### 3.1 Packages

The active repo has 16 packages:

```text
@kwivajs/core, @kwivajs/data, @kwivajs/http, @kwivajs/auth, @kwivajs/client,
@kwivajs/ui, @kwivajs/jobs, @kwivajs/events, @kwivajs/mail, @kwivajs/cli,
@kwivajs/testing, @kwivajs/storage, @kwivajs/mcp, @kwivajs/workflows,
@kwivajs/jobs-pg-boss, @kwivajs/mail-resend
```

The provider packages are config-selected adapters with internal builders and
installers; none is an app-facing `defineX` factory.

`@kwivajs/ai` does not exist. The Cloud plan proposes it as ADR-gated. No LLM SDK or provider client is currently sealed in `test/functionality/engine-imports.test.ts`.

### 3.2 Generator conventions

`packages/cli/src/make/registry.ts` defines `MakeKind`, `MakeTarget`, and `MAKE_TARGETS`. `packages/cli/src/make/generator.ts` provides:

- `planConstruct(kind, rawName, now)` — pure path and template computation.
- `writeConstruct(root, kind, rawName, now)` — writes to the default folder and refuses to overwrite.

Current rules: kebab-case file names, PascalCase const names, catalog suffix on the const, deterministic templates, and UTC-orderable timestamps only for migrations. The builder must call these helpers or an equivalent reviewed facade rather than inventing new file shapes.

### 3.3 ADR-0021 constraint

ADR-0021 states:

> No LLM or sampling inside the framework; tools are deterministic backend operations only — the app supplies the model.

Therefore:

- `@kwivajs/mcp` stays deterministic.
- The builder may read the app's MCP tool catalog as context, but it must not add model calls to tools.
- LLM calls are isolated in `@kwivajs/ai/providers` and invoked only by the Cloud builder service.

### 3.4 Cloud integration seam

`docs/features/cloud.md` C6 Step 8 defines the builder preview hook: the Cloud accepts a validated patch artifact and creates a protected preview deployment. C6 Step 9 requires validation results before preview creation. C6 Step 10 requires explicit approval before builder changes affect production.

The builder must not open Neon or Cloudflare clients itself. It calls `@kwivajs/deploy` contracts implemented by `@kwivajs/neon` and `@kwivajs/cloudflare`.

### 3.5 Panel, UI kit, and CMS integration seam

`docs/features/panel.md` defines generated artifacts:

```text
src/.kwiva/types/panel.manifest.gen.ts
src/.kwiva/types/panel.server.gen.ts
src/.kwiva/pages/panel/**              # generated page modules
src/ui/layouts/panel/root.tsx      # app-owned shell layout
```

The builder may read these as context and may generate `src/config/panel.ts` and `definePanel*` descriptors as reviewed patches. It must not write into `dist/`, hand-edit generated source, or bypass the Panel conflict policy. Generated screens import components and icon names from `@kwivajs/ui-kit`; the builder never patches UI-kit internals or introduces a second icon set.

The same rule applies to CMS. The builder may generate `src/config/cms.ts` and `defineCms*` descriptors as reviewed patches. It must not mutate CMS content schemas at runtime, hand-edit generated manifests, or bypass approval. See `docs/features/panel.md`, `docs/features/ui-kit.md`, and `docs/features/cms.md` for the full factory and component catalogs.

### 3.7 ADR numbering conflict

ADR-0025 is the accepted numbering registry
(`docs/framework/adr/ADR-0025-adr-numbering-registry.md`). The AI builder owns
ADR-0098 through ADR-0107. Do not hard-code ADR numbers in source code.

## 4. Target product

### 4.1 Builder workspace

The Cloud builder UI has five panels:

1. **Conversation** — prompt, plan, follow-up turns, cancel, retry, and model/provider selector.
2. **Context** — template, model IR snapshot, route map, selected files, allowed paths, and installed packages.
3. **Patch** — file tree, unified diffs, validation status, risk labels, and approval controls.
4. **Preview** — protected URL, deployment status, health checks, screenshot, and click-to-anchor selection.
5. **History** — sessions, turns, patches, previews, approvals, exports, evaluations, and costs.

This UI is a Cloud screen. It is not mounted in `/panel`.

### 4.2 Core records

```ts
export interface AiSession {
  readonly id: string;
  readonly projectId: string;
  readonly createdBy: string;
  readonly templateId: string | null;
  readonly status: "draft" | "active" | "archived";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AiTurn {
  readonly id: string;
  readonly sessionId: string;
  readonly promptHash: string;
  readonly intent: "create" | "edit" | "fix" | "explain" | "export" | "revert";
  readonly anchors: readonly AiAnchor[];
  readonly planId: string;
  readonly patchId: string | null;
  readonly validationId: string | null;
  readonly previewId: string | null;
  readonly status: AiTurnStatus;
  readonly createdAt: string;
}

export interface AiPatch {
  readonly schemaVersion: 1;
  readonly sessionId: string;
  readonly turnId: string;
  readonly baseSnapshotId: string;
  readonly files: readonly AiFileChange[];
  readonly rationale: string[];
  readonly risks: readonly AiRisk[];
  readonly contextRefs: readonly AiContextRef[];
  readonly validationIds: readonly string[];
}

export interface AiFileChange {
  readonly path: string;
  readonly operation: "create" | "update" | "delete" | "rename";
  readonly oldPath?: string;
  readonly beforeHash?: string;
  readonly afterHash?: string;
  readonly content: string;
  readonly generator: string | null;
  readonly factory: string | null;
}

export interface AiValidationReport {
  readonly schemaVersion: 1;
  readonly patchId: string;
  readonly status: "passed" | "failed" | "skipped";
  readonly checks: readonly AiCheckResult[];
  readonly startedAt: string;
  readonly finishedAt: string;
}

export interface AiPreview {
  readonly id: string;
  readonly patchId: string;
  readonly deploymentId: string;
  readonly databaseBranch: string;
  readonly url: string;
  readonly protectedBy: "cloudflare-access";
  readonly expiresAt: string;
  readonly status: "building" | "ready" | "failed" | "expired";
}
```

All records are immutable after creation. Corrections create new turns and new patches.

### 4.3 Package graph

Proposed graph. Arrows mean depends on.

```text
@kwivajs/ai          → @kwivajs/core
@kwivajs/ai          → @kwivajs/deploy
@kwivajs/cloud       → @kwivajs/ai
@kwivajs/cli         → @kwivajs/ai
```

Rules:

- `@kwivajs/ai` root is browser-safe and contains contracts plus `defineAiRecipe`.
- `@kwivajs/ai/server` contains orchestration, patch validation, approvals, redaction, and artifact stores.
- `@kwivajs/ai/providers` is server-only and is the sole owner of LLM SDK imports.
- `@kwivajs/ai/eval` is build-time only and owns evaluation runners and report schemas.
- `@kwivajs/ai` never imports `@kwivajs/cloud`, `@kwivajs/neon`, or `@kwivajs/cloudflare`. Provider work goes through `@kwivajs/deploy` contracts.
- `@kwivajs/cloud` owns the C6 hook and passes deployment requests to `@kwivajs/deploy`.
- `@kwivajs/cli` owns local `kwiva ai:*` wrappers and the `make:ai-recipe` generator.
- No package depends on `@kwivajs/cli`.

### 4.4 Package structure

```text
packages/ai/
  package.json
  tsconfig.json
  README.md
  src/index.ts
  src/recipe/index.ts
  src/contract/index.ts
  src/context/index.ts
  src/plan/index.ts
  src/patch/index.ts
  src/redaction/index.ts
  src/validation/index.ts
  src/approval/index.ts
  src/preview/index.ts
  src/export/index.ts
  src/session/index.ts
  src/eval/index.ts
  src/server/index.ts
  src/providers/index.ts
```

Public subpaths:

| Subpath                 | Runtime            | Exports                                                                                    | Rule                                                          |
| ----------------------- | ------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `@kwivajs/ai`           | Browser and server | `defineAiRecipe`, `AiPatch`, `AiTurn`, `AiAnchor`, risk and validation contracts           | No provider SDK, no `node:*`, no secrets.                     |
| `@kwivajs/ai/server`    | Cloud server only  | `createAiOrchestrator`, redactor, patch store, validator, approval service, export service | No browser components.                                        |
| `@kwivajs/ai/providers` | Cloud server only  | Provider adapters and model registry                                                       | Sole owner of LLM SDK imports. Never imported by app bundles. |
| `@kwivajs/ai/eval`      | Build time         | Golden-case runner, graders, report schema                                                 | No production runtime import.                                 |

### 4.5 App-facing construct

One new app-facing construct is proposed.

```ts
// src/app/ai/recipes/blog-recipe.ts
import { defineAiRecipe } from "@kwivajs/ai";

export const BlogRecipe = defineAiRecipe({
  description: "Generate a blog with posts, categories, and an ops screen.",
  allow: {
    paths: [
      "src/app/models/**",
      "src/app/http/controllers/**",
      "src/ui/pages/**",
      "src/app/panel/**",
      "src/app/cms/**",
    ],
    factories: [
      "defineModel",
      "defineController",
      "definePolicy",
      "definePage",
      "definePanel",
      "definePanelResource",
      "definePanelRelationManager",
      "definePanelPage",
      "definePanelWidget",
      "definePanelAction",
      "definePanelField",
      "definePanelFilter",
      "definePanelLens",
      "definePanelMetric",
      "definePanelNotification",
      "definePanelTool",
      "definePanelView",
      "definePanelChart",
      "definePanelStat",
      "definePanelImport",
      "definePanelExport",
      "definePanelCommand",
      "defineCmsCollection",
      "defineCmsBlock",
      "defineCmsTaxonomy",
      "defineCmsExtension",
      "defineCmsPaymentProvider",
      "defineCmsShippingProvider",
      "defineCmsTaxProvider",
      "defineCmsFormAction",
      "defineCmsWebhookTarget",
      "defineCmsNotificationChannel",
    ],
  },
  context: {
    includeModelIr: true,
    includeRouteTree: true,
    includePanelManifest: true,
    includeCmsManifest: true,
    includeCmsExtensionManifest: true,
  },
  requiredChecks: ["typecheck", "test", "build", "functionality"],
});
```

| Factory          | Suffix   | Folder               | Generator                     |
| ---------------- | -------- | -------------------- | ----------------------------- |
| `defineAiRecipe` | `Recipe` | `src/app/ai/recipes` | `kwiva make:ai-recipe <Name>` |

Rules:

- The const name is the identity and must end with `Recipe`.
- Recipes declare allowlists, context needs, and required checks. They do not contain provider credentials or raw prompts with secrets.
- Default recipes are Cloud-owned. Apps may add recipes discovered from the default folder.
- `kwiva make:ai-recipe` uses `planConstruct` and `writeConstruct`, refuses overwrite, and emits a factory-shaped stub.
- Adding `defineAiRecipe` requires updates to `MAKE_TARGETS`, templates, feature catalog, package map, and barrel snapshot.

### 4.6 Config section

`src/config/ai.ts` is a plain `defineConfig` section.

```ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  enabled: true,
  recipes: ["BlogRecipe"],
  preview: {
    requireApprovalFor: ["migrations", "auth", "policies", "provider-config"],
    ttlHours: 24,
  },
  context: {
    includeSource: "allowlisted-only",
    includeTestFixtures: true,
    redact: ["password", "token", "secret", "apiKey", "connectionString"],
  },
});
```

Validation lives in `@kwivajs/ai/server` as `validateAiConfig`. `enabled: false` means no builder recipe discovery and no builder-generated writes for that app. The builder can still generate a patch for export, but the app does not register recipe factories at boot.

### 4.7 Patch artifact rules

- Schema version starts at `1` and is additive-only.
- Files are sorted by path. Rename is represented as explicit `oldPath` and `path`.
- `beforeHash` and `afterHash` are SHA-256 digests of file content.
- `generator` records the CLI generator used, for example `make:model`.
- `factory` records the factory emitted, for example `defineModel`.
- A patch that touches a path outside the recipe allowlist is rejected before model invocation where possible and always rejected before validation.
- A patch may not modify:
  - `test/functionality/` baselines or gate definitions.
  - `bun.lockb`, lockfiles, or package manager configuration.
  - `.github/workflows/**`, CI config, or deployment credentials.
  - `.env*`, `*.pem`, `*.key`, `id_rsa*`, or secret stores.
  - Framework package source under `packages/**`.
  - Generated `src/.kwiva/**/dist/**` outputs directly.
  - Default-branch protection or repository settings.
- Destructive database migrations, policy changes, auth changes, and provider configuration changes are high-risk and require approval before preview.

### 4.8 Tool and context policy

The builder reads context through a fixed context assembler:

1. Model IR snapshots from `@kwivajs/core` and `@kwivajs/data`.
2. Route-tree types from `src/.kwiva/types/route-tree.gen.ts`.
3. Config section names and validated shapes, without secret values.
4. Generator registry and factory catalog.
5. App file tree restricted to recipe allowlists.
6. Existing tests that define expected behavior.
7. Deterministic MCP tool catalog from `@kwivajs/mcp` when enabled.
8. Panel manifest descriptors when Panel is enabled.

The builder does not use provider management MCP tools. It does not read raw database rows from Neon or Cloudflare. Example values come from synthetic fixtures only.

## 5. Feature inventory

Every item below is in scope for at least one wave. Bracketed labels show the target wave and tier.

### 5.1 Prompt-to-app creation

- [ ] Template picker with canonical Kwiva templates [B2/V1]
- [ ] Natural-language app description to implementation plan [B2/V1]
- [ ] Plan confirmation before source generation [B2/V1]
- [ ] Model-first generation from frozen IR [B2/V1]
- [ ] Controller, policy, contract, and page generation through existing factories [B2/V1]
- [ ] Panel and CMS descriptor generation through reviewed patches [B6/V1.x]
- [ ] Generated screens consume `@kwivajs/ui-kit` components and Phosphor icon names only [B2/V1]
- [ ] CMS extension descriptor and extension config generation through reviewed patches [B6/V1.x]
- [ ] AI builder never installs, activates, or executes CMS extensions [B6/V1.x]
- [ ] CMS runtime schema mutation is rejected; source patches are required [B2/V1]
- [ ] Test generation alongside source generation [B2/V1]
- [ ] Migration generation through `kwiva make:migration` only [B2/V1]
- [ ] Recipe-based custom templates through `defineAiRecipe` [B6/V1.x]
- [ ] Clarifying questions when the prompt is ambiguous [B3/V1.x]
- [ ] Import from a pasted schema or OpenAPI contract [B6/Later]
- [ ] Screenshot-to-layout inspiration without bypassing factories [B6/Later]

### 5.2 Iterative editing

- [ ] Follow-up prompt on the same session [B3/V1]
- [ ] Patch applies only to files relevant to the current turn [B3/V1]
- [ ] File, symbol, route, and component anchors [B3/V1]
- [ ] Visual click-to-anchor from the protected preview [B3/V1.x]
- [ ] Screenshot region anchor with hashed screenshot reference [B3/V1.x]
- [ ] Explain-before-edit mode [B3/V1.x]
- [ ] Fix mode from validation or runtime errors [B4/V1]
- [ ] Revert turn to a prior patch snapshot [B6/V1]
- [ ] Conflict detection when the app changed since the base snapshot [B6/V1]
- [ ] Branch session for alternate approaches [B6/V1.x]
- [ ] Multi-user comments and suggestions [B6/V1.x]

### 5.3 Validation and repair

- [ ] Patch schema validation [B1/V1]
- [ ] Forbidden path and engine-import checks [B1/V1]
- [ ] Secret and credential scan [B1/V1]
- [ ] Factory and suffix validation [B2/V1]
- [ ] Generator compatibility check [B2/V1]
- [ ] `bun run typecheck` [B4/V1]
- [ ] Package tests [B4/V1]
- [ ] `bun run build` [B4/V1]
- [ ] Functionality gates [B4/V1]
- [ ] Bundle forbidden-pattern scan [B4/V1]
- [ ] Preview smoke tests [B5/V1]
- [ ] Bounded auto-fix loop with attempt limit [B4/V1]
- [ ] No gate weakening: no skipped tests, disabled lint, `@ts-ignore`, or baseline edits [B4/V1]
- [ ] Human review required after repeated auto-fix failure [B4/V1]
- [ ] Risk classification for migrations, auth, policies, and provider config [B4/V1]

### 5.4 Preview and approval

- [ ] Validated patch creates a preview request only [B5/V1]
- [ ] Cloud C6 hook creates Neon branch per preview [B5/V1]
- [ ] Cloud C3 creates Cloudflare preview hostname [B5/V1]
- [ ] Cloudflare Access protects preview URL [B5/V1]
- [ ] `noindex` header and preview banner [B5/V1]
- [ ] Preview health, route, asset, and database probes [B5/V1]
- [ ] TTL expiry and cleanup [B5/V1]
- [ ] Diff review before production [B5/V1]
- [ ] Explicit approval for high-risk previews [B5/V1]
- [ ] Explicit approval before production promotion [B5/V1]
- [ ] Reject, comment, and request-change actions [B5/V1.x]
- [ ] Compare two previews side by side [B6/Later]

### 5.5 Git export and collaboration

- [ ] Download patch as `.patch` file [B6/V1]
- [ ] Export to a new Git branch [B6/V1]
- [ ] Open a draft pull request [B6/V1]
- [ ] Conventional commit messages from turn intent [B6/V1]
- [ ] No force push and no direct default-branch commit [B6/V1]
- [ ] CI status mirrored into the builder [B6/V1]
- [ ] Signed-commit support when the provider allows it [B6/V1.x]
- [ ] Custom Git provider adapters [B6/V1.x]

### 5.6 Security and privacy

- [ ] Prompt context redaction before provider call [B1/V1]
- [ ] Output redaction before patch storage [B1/V1]
- [ ] Log and trace redaction [B1/V1]
- [ ] Prompt injection boundaries in context assembly [B1/V1]
- [ ] Per-session scoped Cloud token with deny-by-default abilities [B1/V1]
- [ ] Tenant and project isolation [B1/V1]
- [ ] Rate limits and token quotas per user and project [B7/V1]
- [ ] Raw prompt retention off by default [B7/V1]
- [ ] Encrypted artifact store with retention policy [B7/V1]
- [ ] Audit events for every generation, approval, export, and revert [B7/V1]
- [ ] Provider model allowlist [B7/V1]
- [ ] Abuse detection and automatic session stop [B7/V1.x]

### 5.7 Evaluation and operations

- [ ] Golden prompt corpus [B7/V1]
- [ ] Structural, compile, gate, and smoke graders [B7/V1]
- [ ] Secret-leak and unsafe-import graders [B7/V1]
- [ ] Judge calibration against human labels [B7/V1]
- [ ] Base-model baseline per provider change [B7/V1]
- [ ] Pass@k, patch acceptance, revert, and time-to-preview metrics [B7/V1]
- [ ] Cost and latency dashboards [B7/V1]
- [ ] Regression gate before model or prompt promotion [B7/V1]
- [ ] Dataset versioning and eval report retention [B7/V1]
- [ ] Canary rollout for a new model or recipe set [B7/V1.x]

## 6. Workflow detail

### 6.1 Create flow

```text
Prompt + template
  → clarify intent
  → assemble redacted app context
  → produce implementation plan
  → user confirms plan
  → generate patch through generator/factory rules
  → validate patch schema and policy
  → run typecheck, tests, build, and functionality gates
  → bounded auto-fix loop
  → submit validated patch to Cloud C6
  → Neon branch + Cloudflare protected preview
  → review diff
  → approve and promote, or revise
  → export to Git
```

The builder never writes directly to the active production deployment.

### 6.2 Iteration flow

Each follow-up turn creates a new immutable `AiTurn`. The turn stores:

- Prompt hash, not raw prompt by default.
- Anchors selected by the user.
- Base snapshot ID.
- Plan ID.
- Patch ID.
- Validation report ID.
- Preview ID.
- Approval or rejection ID.
- Token usage and cost metadata.

If the source snapshot changed since the last accepted patch, the builder reports a conflict and asks for a rebase. It never silently overwrites user edits.

### 6.3 Anchor schema

```ts
export interface AiAnchor {
  readonly kind:
    "file" | "symbol" | "route" | "component" | "screenshot-region";
  readonly path: string;
  readonly symbol?: string;
  readonly lineStart?: number;
  readonly lineEnd?: number;
  readonly route?: string;
  readonly componentId?: string;
  readonly screenshotHash?: string;
  readonly note: string;
}
```

Anchors are hints, not authority. The patch validator still enforces allowlists and gates.

### 6.4 Risk classification

| Risk      | Examples                                                                                                  | Preview rule                          | Production rule                          |
| --------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------- |
| Low       | New page, copy change, Panel override, simple controller                                                  | Validation only                       | Explicit approval before promotion       |
| Medium    | New model, migration, policy, job, or seeder                                                              | Validation only; approval recommended | Explicit approval before promotion       |
| High      | Auth config, policy broadening, direct SQL, provider config, CI-adjacent file, deletion of existing files | Explicit approval before preview      | Explicit approval plus final diff review |
| Forbidden | Secrets, lockfile edits, gate edits, framework package edits, provider credentials                        | Reject patch                          | Reject patch                             |

Forbidden changes are never auto-approved. High-risk changes cannot be applied by an auto-fix loop.

### 6.5 Redaction model

Redaction runs at four boundaries:

1. **Context in** — strip env files, secrets, tokens, connection strings, private keys, cookies, session dumps, and raw production rows. Replace values with stable placeholders.
2. **Provider call** — send only the redacted context and current turn. Do not send provider credentials or full repository history.
3. **Patch out** — reject any generated file that reintroduces a redacted value or forbidden path.
4. **Observability** — log prompt hashes, file paths, check IDs, and token counts. Do not log prompt bodies, patch bodies, tool payloads, or redacted values.

Redaction tests use corpus fixtures containing realistic false positives: connection-string-like sample values, JWT-shaped test tokens, private-key headers in docs, and environment variable names without values.

## 7. Wave plan

Each wave ends with a green local gate, a small changeset, and no production deployment. Commit after each listed commit point.

### B0 — Confirm decisions and ADRs

**Files:** documentation and ADRs only.

**Consumes:** ADR-0009, ADR-0013, ADR-0021, Cloud C0 decisions, Panel phase A/B decisions and ADR-0066–ADR-0079.

**Produces:** written decisions that unblock implementation.

- [ ] **Step 1: Confirm `@kwivajs/ai` is approved** and draw ADR numbers from the
      AI builder block, ADR-0098 through ADR-0107.
- [ ] **Step 2: Confirm package subpaths** from section 4.4 and the no-provider-SDK-in-root rule.
- [ ] **Step 3: Confirm `defineAiRecipe`** as the only new app-facing factory and `kwiva make:ai-recipe` as its generator.
- [ ] **Step 4: Confirm the LLM provider adapter** and pin the SDK in `@kwivajs/ai/providers` only.
- [ ] **Step 5: Confirm Cloud C6 contract**: validation before preview, approval before production and high-risk previews.
- [ ] **Step 6: Confirm raw prompt retention default is off** and choose encrypted artifact retention windows.
- [ ] **Step 7: Confirm Git provider adapters** and billing/cost-control provider.
- [ ] **Step 8: Confirm whether an AI Gateway adapter is in scope** or deferred behind another ADR.
- [ ] **Step 9: Commit the decision record.**

```bash
git add docs/features/ai-builder.md docs/features/cloud.md docs/framework/adr
git commit -m "docs(ai-builder): confirm builder scope and implementation decisions"
```

**Gate:** no open decision blocks B1.

### B1 — Contracts, redaction, and sandbox foundations

**Files:**

- Create: `packages/ai/` package files and domain folders from section 4.4.
- Modify: `test/functionality/engine-imports.test.ts`, `graph.test.ts`, barrel snapshot.
- Modify: `docs/framework/06-package-map.md`.

**Interfaces:**

- Consumes: `@kwivajs/core`, `@kwivajs/deploy` artifact contracts.
- Produces: `AiSession`, `AiTurn`, `AiPatch`, `AiValidationReport`, redactor, session store interface, and deny-by-default token scope.

- [ ] **Step 1: Scaffold `packages/ai`** with `.`, `/server`, `/providers`, and `/eval` entry points and all domain folders.
- [ ] **Step 2: Implement contract types** with schema version 1 and frozen immutable records.
- [ ] **Step 3: Implement `validateAiPatch`** for path allowlists, forbidden files, hash format, and operation validity.
- [ ] **Step 4: Implement the redactor** with stable placeholders and reversible-only-inside-encrypted-store semantics.
- [ ] **Step 5: Implement prompt injection boundaries** by separating trusted instructions from untrusted app context.
- [ ] **Step 6: Implement session and artifact store interfaces** with project and tenant scoping.
- [ ] **Step 7: Implement deny-by-default session abilities** for builder operations.
- [ ] **Step 8: Seal the LLM SDK** to `packages/ai/src/providers/` in the engine-imports gate.
- [ ] **Step 9: Write tests** for schema validation, forbidden paths, redaction corpus, tenant isolation, token scope denial, and no engine import in root or server.
- [ ] **Step 10: Run gates and commit.**

```bash
bun test packages/ai
bun run typecheck
bun test test/functionality/ --path-ignore-patterns="archive"
git add packages/ai test docs/framework .changeset
git commit -m "feat(ai): add builder contracts redaction and sandbox foundations"
```

**DoD:** no secret or forbidden path can enter a stored patch, and no LLM SDK is imported outside the provider subpath.

### B2 — Prompt-to-app generation with one template

**Files:**

- Create: `packages/ai/src/{context,plan,patch,validation}/`.
- Modify: `packages/ai/src/providers/index.ts`.
- Modify: `packages/cli/src/make/registry.ts`, `templates.ts`.
- Modify: `docs/framework/07-feature-catalog.md`.

**Interfaces:**

- Consumes: model IR, route-tree codegen, generator registry, redactor.
- Produces: one canonical template, a confirmed plan, a patch built from existing `defineX` factories, and `defineAiRecipe` with `make:ai-recipe`.

- [ ] **Step 1: Add `defineAiRecipe`** with suffix validation and frozen return value.
- [ ] **Step 2: Add `MakeKind` entry `ai-recipe`** targeting `src/app/ai/recipes` with suffix `Recipe`.
- [ ] **Step 3: Add the `make:ai-recipe` template** using existing `planConstruct` and `writeConstruct`.
- [ ] **Step 4: Implement context assembly** from model IR, route tree, config shapes, generator catalog, and allowed files.
- [ ] **Step 5: Implement plan generation** with explicit user confirmation before patch generation.
- [ ] **Step 6: Implement one canonical template** that creates a model, policy, controller, page, and tests through existing generators.
- [ ] **Step 7: Ensure every emitted file uses a documented factory** and default folder.
- [ ] **Step 8: Implement static validation** for factory names, suffixes, generator names, and forbidden imports.
- [ ] **Step 9: Write tests** for recipe suffix validation, generator snapshot, context redaction, plan shape, factory-only emission, and template patch determinism.
- [ ] **Step 10: Run gates and commit.**

```bash
bun test packages/ai packages/cli
bun run ci
git add packages/ai packages/cli docs/framework .changeset
git commit -m "feat(ai): add prompt-to-app generation with one template"
```

**DoD:** one prompt produces a reviewable patch whose files all use documented factories and generators.

### B3 — Iterative edits and anchors

**Files:**

- Modify: `packages/ai/src/{session,patch,context}/`.
- Create: anchor resolver under `packages/ai/src/context/`.
- Modify: Cloud builder UI contracts in `packages/cloud/src/ai/`.

**Interfaces:**

- Consumes: immutable turns and patch snapshots from B1 and B2.
- Produces: follow-up turns, file/symbol/route/component/screenshot anchors, conflict detection, and revert to prior patch.

- [ ] **Step 1: Implement turn sequencing** so each follow-up references a base snapshot.
- [ ] **Step 2: Implement anchor validation** against the current snapshot.
- [ ] **Step 3: Restrict generated changes** to files related to the turn anchors unless the user expands scope.
- [ ] **Step 4: Add explain-before-edit mode** that produces a plan without a patch.
- [ ] **Step 5: Add conflict detection** for user edits after a snapshot.
- [ ] **Step 6: Add revert patch generation** to restore a prior accepted snapshot.
- [ ] **Step 7: Add visual click-to-anchor from preview** through a Cloud UI contract, without granting source write authority.
- [ ] **Step 8: Write tests** for anchor resolution, scope restriction, snapshot conflict, revert, and immutable turn history.
- [ ] **Step 9: Run gates and commit.**

```bash
bun test packages/ai packages/cloud
bun run ci
git add packages/ai packages/cloud .changeset
git commit -m "feat(ai): add iterative edits and preview anchors"
```

**DoD:** a follow-up prompt changes only anchored or explicitly allowed files and can be reverted without mutating history.

### B4 — Validation pipeline and bounded auto-fix

**Files:**

- Modify: `packages/ai/src/validation/`.
- Create: validators for typecheck, tests, build, functionality gates, bundle scan, and risk classification.
- Modify: Cloud C6 request contract to require a validation report ID.

**Interfaces:**

- Consumes: validated patch from B2 and Cloud build commands from C1.
- Produces: `AiValidationReport`, risk labels, and an optional auto-fixed patch.

- [ ] **Step 1: Implement validation stages** in order: schema, policy, factory, typecheck, unit tests, build, functionality gates, bundle scan.
- [ ] **Step 2: Run commands from the app root** with no shell interpolation from model output.
- [ ] **Step 3: Record each check result** with command ID, exit status, duration, and redacted summary.
- [ ] **Step 4: Implement risk classification** from section 6.4.
- [ ] **Step 5: Implement bounded auto-fix** with a maximum attempt count and identical command set on every attempt.
- [ ] **Step 6: Forbid gate weakening** by rejecting patches that modify gate files, baselines, skip markers, `@ts-ignore`, or lint disables.
- [ ] **Step 7: Require human review** after repeated auto-fix failure.
- [ ] **Step 8: Implement fix mode** from validation or runtime error output, with log redaction.
- [ ] **Step 9: Write tests** for each validation stage, command injection resistance, gate-weakening rejection, risk labels, attempt limits, and report immutability.
- [ ] **Step 10: Run gates and commit.**

```bash
bun test packages/ai packages/cli
bun run ci
bun test test/functionality/ --path-ignore-patterns="archive"
git add packages/ai packages/cloud packages/cli .changeset
git commit -m "feat(ai): add validation pipeline and bounded auto-fix"
```

**DoD:** no patch reaches preview without a passing validation report, and no auto-fix can weaken a gate.

### B5 — Protected preview and approval

**Files:**

- Modify: `packages/ai/src/{approval,preview}/`.
- Modify: `packages/cloud/src/ai/` to implement the C6 builder hook.
- Modify: `docs/features/cloud.md` to keep the C6 contract exact.

**Interfaces:**

- Consumes: validated patch artifact and Cloud C1/C2/C3 deployment pipeline.
- Produces: `AiPreview`, approval records, rejection records, and production promotion request.

- [ ] **Step 1: Convert a validated patch** into a Cloud preview request with artifact ID and validation report ID.
- [ ] **Step 2: Require a new Neon branch** for every preview from a protected base branch.
- [ ] **Step 3: Run migrations on the preview branch** before activation through the Cloud C2 path.
- [ ] **Step 4: Create a Cloudflare preview hostname** through the Cloud C3 path.
- [ ] **Step 5: Protect the hostname with Cloudflare Access** and app-facing Kwiva auth. Access does not grant app roles.
- [ ] **Step 6: Add `noindex` header, preview banner, and TTL expiry.**
- [ ] **Step 7: Run health, route, asset, and database probes** before marking preview ready.
- [ ] **Step 8: Require explicit approval** for high-risk previews.
- [ ] **Step 9: Require explicit approval** before production promotion.
- [ ] **Step 10: Add reject, comment, and request-change actions** that never mutate the patch artifact.
- [ ] **Step 11: Write tests** for validation requirement, branch isolation, Access scoping, TTL, probe failures, approval gating, and rejection immutability.
- [ ] **Step 12: Run gates and commit.**

```bash
bun test packages/ai packages/cloud packages/deploy
bun run ci
git add packages/ai packages/cloud packages/deploy docs/features .changeset
git commit -m "feat(ai): add protected previews and approval gating"
```

**DoD:** a generated app can be previewed only through an isolated protected branch, and production promotion always requires human approval.

### B6 — Git export, recipes, and version management

**Files:**

- Modify: `packages/ai/src/export/`.
- Modify: `packages/cli/src/` for `kwiva ai:*` commands.
- Modify: `packages/ai/src/recipe/` for custom recipe discovery.
- Modify: `docs/framework/07-feature-catalog.md`, `docs/framework/project-structure.md`.

**Interfaces:**

- Consumes: accepted patch, approval record, Git adapter configuration, and recipe factories.
- Produces: patch download, branch export, draft pull request, version comparison, and safe revert.

- [ ] **Step 1: Add `kwiva ai:generate`** for local reproducible generation from a prompt file.
- [ ] **Step 2: Add `kwiva ai:apply`** that applies only a validated patch to a clean worktree.
- [ ] **Step 3: Add `kwiva ai:preview`** that submits a validated patch to Cloud using an explicit reference.
- [ ] **Step 4: Add `kwiva ai:export`** that writes a `.patch` file or exported branch artifact.
- [ ] **Step 5: Add `kwiva ai:eval`** wired to `packages/ai/src/eval/`.
- [ ] **Step 6: Add `kwiva ai:doctor`** to validate AI config, recipes, provider reference, and redaction rules.
- [ ] **Step 7: Implement Git branch export** with conventional commit messages and no force push.
- [ ] **Step 8: Implement draft pull request creation** behind the Cloud Git adapter from C1.
- [ ] **Step 9: Mirror CI status** into the builder without granting write authority to CI results.
- [ ] **Step 10: Add recipe discovery** from `src/app/ai/recipes/` and explicit `defineApp` arrays only when outside the app tree.
- [ ] **Step 11: Add conflict-safe version compare and revert.**
- [ ] **Step 12: Write tests** for CLI commands, patch download, branch export, PR draft creation, CI mirroring, recipe discovery, and revert safety.
- [ ] **Step 13: Run gates and commit.**

```bash
bun test packages/ai packages/cli packages/cloud
bun run ci
git add packages/ai packages/cli packages/cloud docs/framework .changeset
git commit -m "feat(ai): add git export recipes and version management"
```

**DoD:** every accepted patch can be exported or reverted without bypassing Git review, and every new app-facing AI construct has a factory and generator.

### B7 — Evaluation, cost controls, and release

**Files:**

- Modify: `packages/ai/src/{eval,server,providers}/`.
- Modify: `packages/cloud/src/{usage,audit,ai}/`.
- Modify: docs listed in section 9.
- Modify: ADR index and changesets.

**Interfaces:**

- Consumes: all previous waves.
- Produces: evaluation-gated releases, usage dashboards, audit events, and release documentation.

- [ ] **Step 1: Build the golden prompt corpus** across blog, todo, panel, auth, jobs, storage, and multi-tenant templates.
- [ ] **Step 2: Implement graders** for structure, factory compliance, compile, tests, gates, smoke, secret leakage, forbidden imports, and semantic diff scope.
- [ ] **Step 3: Calibrate a judge** against human labels and record agreement metrics.
- [ ] **Step 4: Record base-model baselines** per provider or model change.
- [ ] **Step 5: Compute pass@k, patch acceptance, revert rate, time-to-preview, token use, and cost per accepted patch.**
- [ ] **Step 6: Gate model or prompt changes** on evaluation thresholds.
- [ ] **Step 7: Add per-user and per-project rate limits, token quotas, and spend controls** through Cloud usage surfaces.
- [ ] **Step 8: Make raw prompt retention opt-in** and encrypted with retention expiry.
- [ ] **Step 9: Add audit events** for generation, validation, preview, approval, rejection, export, revert, and eval promotion.
- [ ] **Step 10: Run security review** for prompt injection, tenant isolation, artifact access, model-provider permissions, and log redaction.
- [ ] **Step 11: Update package map, feature catalog, project structure, Cloud, Panel, UI kit, phase plan, ADR index, and changesets.**
- [ ] **Step 12: Run the full gate and commit.**

```bash
bun test packages/ai packages/cloud
bun run ci
bun test test/functionality/ --path-ignore-patterns="archive"
git add packages docs .changeset
git commit -m "chore(ai): evaluate harden and release the builder"
```

**DoD:** every model or prompt promotion has an eval report, cost controls are active, and no raw prompt or secret is exposed in logs, traces, cache, or audit diffs.

## 8. Verification matrix

Run these after every wave and before any merge.

| Level               | Command or check                                                      | What it proves                                                               |
| ------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Typecheck           | `bun run typecheck`                                                   | Strict TypeScript across new AI packages and generator additions.            |
| Unit                | `bun test packages/ai packages/cli packages/cloud`                    | Contracts, redaction, patch validation, recipes, approval, and export logic. |
| App tests           | `bun run test`                                                        | Workspace package tests.                                                     |
| Functionality       | `bun test test/functionality/ --path-ignore-patterns="archive"`       | Engine seals, graph, barrel surface, size budgets, and folders.              |
| Full CI             | `bun run ci`                                                          | Typecheck, tests, build, and functionality suite.                            |
| Patch policy        | Forbidden-path and secret corpus over every generated patch           | No secrets, gate edits, lockfile edits, or provider credentials.             |
| Factory audit       | Every emitted file maps to a documented factory and generator         | ADR-0009 compliance.                                                         |
| Gate weakening scan | Reject `@ts-ignore`, lint disables, skipped tests, and baseline edits | Auto-fix cannot lower the quality bar.                                       |
| Preview smoke       | Health, route, asset, and database probes on a protected preview      | Generated app actually boots in the Cloud C2/C3 path.                        |
| Isolation           | Cross-project and cross-tenant artifact access attempts               | Builder sessions cannot read another project's context or patch.             |
| Eval gate           | Regression report passes thresholds before model or prompt promotion  | Builder quality is measurable and versioned.                                 |

Gate updates expected in B1 through B7:

| Gate                        | Required change                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `engine-imports.test.ts`    | Add LLM SDKs only to `packages/ai/src/providers/`. Do not add provider SDKs to root, server, eval, app code, or Cloud. |
| `graph.test.ts`             | Keep `@kwivajs/ai → core, deploy`; `@kwivajs/cloud → ai`; `@kwivajs/cli → ai`. No cycles. `KNOWN_UNUSED` only shrinks. |
| `barrel-surface.test.ts`    | New subpaths add symbols. Existing symbols are never removed or renamed.                                               |
| `size-budget.test.ts`       | New files at most 400 lines and new functions at most 80 lines. Baseline only shrinks.                                 |
| `folder-convention.test.ts` | Every new domain folder has an `index.ts`. No baseline entries.                                                        |

## 9. Documentation and release updates

Required doc edits across waves:

- `docs/framework/06-package-map.md`: add `@kwivajs/ai` with root, `/server`, `/providers`, and `/eval` surfaces and dependency edges.
- `docs/framework/07-feature-catalog.md`: add `defineAiRecipe`, suffix `Recipe`, folder `src/app/ai/recipes`, generator `kwiva make:ai-recipe`, and the `kwiva ai:*` platform commands.
- `docs/framework/project-structure.md`: add `src/config/ai.ts` and `src/app/ai/recipes/`.
- `docs/features/cloud.md`: keep the C6 builder hook exact and document the preview request fields.
- `docs/features/panel.md`: keep the opt-in embedded boundary and state that the builder may generate Panel config and factories but never hosts them.
- `docs/features/ui-kit.md`: keep generated screens on shadcn-derived components and Phosphor icon names; no calendar, no patched UI-kit internals.
- `docs/features/panel.md` and `docs/features/cms.md`: keep Panel, CMS, and CMS extension descriptor generation in the reviewed patch catalog; keep runtime CMS schema mutation, extension installation, activation, execution, and provider management forbidden.
- `docs/framework/adr/`: add all AI ADRs with resolved numbers.
- `docs/phases/00-master-plan.md`: add the AI builder milestone after M12 or as a Cloud product-track milestone approved by ADR.
- `docs/r1-r2-r3.md`: add AI entries to the applicable release checklist without rewriting historical R0 through R3 status.
- Changesets: new package at `0.0.1`, additive minors for CLI, Cloud, and docs-affected packages, and no breaking changes.

## 10. ADRs to add

Allocate these from ADR-0098 through ADR-0107. The labels below are planning
placeholders; only numbers in that block may be used.

| ADR       | Decision                                                                                                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| AI ADR 1  | LLM calls exist only in `@kwivajs/ai/providers` inside the Cloud builder service; framework runtime and MCP stay deterministic.                 |
| AI ADR 2  | `AiPatch` schema version 1 is the only accepted generated-change artifact.                                                                      |
| AI ADR 3  | Validation happens before preview; explicit approval is required for production and high-risk previews.                                         |
| AI ADR 4  | Generated source uses documented `defineX` factories, `kwiva make:*` generators, and default folders; raw arbitrary source writes are rejected. |
| AI ADR 5  | Context, patch output, and observability are redacted; raw prompts are not retained by default.                                                 |
| AI ADR 6  | Builder previews use a Neon branch and Cloudflare-protected hostname through Cloud C2 and C3.                                                   |
| AI ADR 7  | Git export creates a branch or draft pull request and never bypasses branch protection or CI.                                                   |
| AI ADR 8  | Evaluation gates model, prompt, and recipe promotions with versioned reports.                                                                   |
| AI ADR 9  | Provider model access is allowlisted and cost-controlled per user and project.                                                                  |
| AI ADR 10 | `defineAiRecipe` is the only new app-facing AI construct and ships with `kwiva make:ai-recipe`.                                                 |

## 11. Risks and mitigations

| Risk                                        | Mitigation                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| LLM SDK leaks into app runtime              | Sole owner `@kwivajs/ai/providers`, engine seal, bundle scan, and no root import of provider subpath.        |
| Generated source bypasses factories         | Factory audit, generator allowlist, suffix checks, and patch rejection.                                      |
| Prompt injection through app context        | Trusted/untrusted boundary, instruction separation, redaction, and tool deny-by-default.                     |
| Secret exfiltration                         | Four-boundary redaction, secret corpus tests, raw prompt retention off by default, and log scrubbing.        |
| Gate weakening by auto-fix                  | Forbidden gate edits, no skipped tests or suppressions, immutable baselines, and human review after failure. |
| Patch drift after user edits                | Base snapshot hashes, conflict detection, and no silent overwrite.                                           |
| Preview leaks production data               | New Neon branch per preview, synthetic fixtures, environment-scoped secrets, and isolation tests.            |
| Cloudflare Access mistaken for app auth     | Kwiva remains app-facing authority; Access protects the URL only.                                            |
| Builder changes production without approval | Validation-only preview path and explicit approval gate for production.                                      |
| Git export bypasses review                  | No direct default-branch commit, no force push, draft PR, and CI status mirroring.                           |
| Cost runaway                                | Rate limits, token quotas, spend controls, model allowlist, and session stop on abuse signals.               |
| Evaluation overfits to golden prompts       | Human-labeled judge calibration, held-out cases, pass@k, and revert-rate monitoring.                         |
| Scope creep into Panel visual builder       | Cloud-only workspace, reviewed-source Panel boundary, and explicit non-goals.                                |
| ADR numbering collision                     | Use the ADR-0025 registry block and keep numbers out of source code.                                         |

## 12. Open decisions

Recommended defaults are reflected in this plan. Confirm them in B0.

1. `@kwivajs/ai` is approved as an ADR-gated package.
2. `defineAiRecipe` is the only new app-facing AI construct.
3. LLM provider SDK is pinned in B0 and imported only by `@kwivajs/ai/providers`.
4. AI Gateway support is deferred until a separate provider ADR is approved.
5. Raw prompt retention is off by default; encrypted patches and reports use a defined retention window.
6. Validation is required before preview; explicit approval is required before production and high-risk previews.
7. Git adapters follow the Cloud C1 Git provider choice.
8. Billing and spend controls follow the Cloud C6 billing provider choice.
9. Visual screenshot anchors use hashed screenshot references and never store raw screenshots by default.
10. Evaluation thresholds are set from base-model baselines recorded in B7.
11. ADR numbers come from the AI builder block in the ADR-0025 registry.

These decisions block B1 implementation until recorded in ADRs.

## 13. Final definition of done

The AI builder is complete when all of the following hold:

1. A prompt plus a template produces a working Kwiva app patch that passes typecheck, tests, build, functionality gates, bundle scans, and preview smoke checks.
2. Every generated app file uses a documented `defineX` factory and a `kwiva make:*` generator where a construct is introduced.
3. `defineAiRecipe` exists with suffix validation, discovers from `src/app/ai/recipes`, and has `kwiva make:ai-recipe`.
4. Follow-up prompts use immutable turns, scoped anchors, snapshot conflict detection, and safe revert.
5. No LLM SDK or provider client appears outside `@kwivajs/ai/providers`, and no LLM call appears in framework runtime or MCP tools.
6. No secret, raw production row, credential, connection string, gate edit, or lockfile edit can enter a prompt, patch, log, trace, cache, or audit diff.
7. Every preview is a validated patch deployed to a new Neon branch with a Cloudflare-protected hostname and TTL.
8. Production promotion requires explicit approval and reuses the Cloud deployment pipeline.
9. Git export creates a branch or draft pull request without bypassing CI or branch protection.
10. Evaluation reports gate model, prompt, and recipe promotions with versioned datasets and baselines.
11. Package map, feature catalog, project structure, Cloud, Panel, UI kit, phase plan, ADR index, and changesets are updated.
12. `bun run ci` and `bun test test/functionality/ --path-ignore-patterns="archive"` pass.

## 14. Verification register

Confirm these facts during B0 and update this plan when resolved:

- Exact ADR numbers after provider, Panel, UI-kit, and module reservations.
- Exact LLM provider, SDK package, model identifier, and version pin.
- Whether an AI Gateway adapter is approved or deferred.
- Exact Git provider adapters inherited from Cloud C1.
- Exact billing provider and spend-control model inherited from Cloud C6.
- Retention windows for raw prompts, patches, preview artifacts, logs, traces, and evaluation reports.
- Whether raw screenshots are ever stored, and if so, under what encryption and retention policy.
- Exact evaluation thresholds for pass@k, acceptance rate, revert rate, secret-leak rate, and cost per accepted patch.
- Whether Cloudflare Access policies require organization SSO or email-based rules for preview hostnames.
- Whether the example templates used in B7 cover auth, jobs, storage, multi-tenancy, and Panel overrides.
