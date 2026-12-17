# @kwivajs/workflows

Durable, resumable workflows for Kwiva. A workflow survives a crash or deploy,
can pause for hours or months, waits for signals, and replays its steps
deterministically.

OpenWorkflow and Postgres are sealed inside this package. Use `defineWorkflow`
when work must be durable; use `@kwivajs/jobs` for ordinary queued work.

## Install

```bash
bun add @kwivajs/workflows
```

## What it owns

- `defineWorkflow(options, handler)` — a durable workflow with steps, sleeps,
  child workflows and signals.
- The runtime: `initWorkflows`, `resetWorkflows`, `getWorkflowsRuntime`,
  `getWorkflowsClient`, `registerWorkflows`.
- Control: `startWorker`, `sendWorkflowSignal`, `cancelWorkflowRun`,
  `rerunWorkflowRun`.
- The test harness: `withWorkflows`, `tickWorkflows` (in-memory backend, real
  worker).
- `WorkflowsConfig` / `validateWorkflowsConfig` for `src/config/workflows.ts`.
- Replay helpers: `adaptWorkflowHandle`, `createWorkflowSpec`,
  `createBackend`, `createClient`, `createWorker`.

## Usage

### Workflow

**Const names end with `Workflow`:**

```ts
// src/app/workflows/send-welcome-email.ts
import { defineWorkflow } from "@kwivajs/workflows";

export const SendWelcomeEmailWorkflow = defineWorkflow(
  { name: "send-welcome-email" },
  async ({ input, step }) => {
    const user = await step.run({ name: "fetch-user" }, () =>
      User.findOrFail(input.userId)
    );
    await step.sleep("wait-1h", "1h");
    await step.run({ name: "send-email" }, () => sendWelcomeEmail(user));
    return { userId: user.id };
  }
);
```

The const name is the Kwiva identity; `name` is the **durable** identity.
Changing either while runs are in flight orphans those runs. Side effects and
non-deterministic values belong inside `step.run`; step names are stable and
step outputs must be JSON-serializable. `version` plus conditional handler code
preserves replay of in-flight runs across deployments.

`step` is OpenWorkflow's API: `run`, `sleep`, `runWorkflow`, `sendSignal`,
`waitForSignal`.

### Start and control runs

```ts
const handle = await SendWelcomeEmailWorkflow.start({ userId: "1" });
const result = await handle.result({ timeoutMs: 60_000 });

import {
  cancelWorkflowRun,
  rerunWorkflowRun,
  sendWorkflowSignal,
} from "@kwivajs/workflows";

await cancelWorkflowRun(handle.workflowRun.id);
await rerunWorkflowRun(handle.workflowRun.id, { fromStep: "fetch-user" });
await sendWorkflowSignal({
  signal: `approval:${orderId}`,
  data: { approved: true },
});
```

`start` accepts OpenWorkflow run options (`availableAt`, `deadlineAt`,
`idempotencyKey`). `schedule(input, { cron, id?, timezone? })` persists a
recurring schedule.

### Worker

```bash
kwiva workflows:work
kwiva workflows:work --concurrency=4
```

The command loads app config, registers discovered workflows and polls until
SIGINT/SIGTERM. It does not auto-start in `kwiva dev` because a polling worker
has side effects; run it as a separate process against the same Postgres
database.

### Testing

```ts
import { withWorkflows } from "@kwivajs/workflows";
import { SendWelcomeEmailWorkflow } from "../src/app/workflows/send-welcome-email";

test("send welcome email", async () => {
  await withWorkflows([SendWelcomeEmailWorkflow], async () => {
    const handle = await SendWelcomeEmailWorkflow.start({ userId: "1" });
    expect(await handle.result({ timeoutMs: 5_000 })).toEqual({
      userId: "1",
    });
  });
});
```

`withWorkflows` installs an in-memory backend and a real worker, then disposes
both. Production state is always Postgres.

## Configuration

```ts
// src/config/workflows.ts
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  backend: "postgres",
  postgres: { url: env("DATABASE_URL"), schema: "openworkflow" },
  worker: { concurrency: 10, leaseDurationMs: 30_000 },
});
```

`postgres.url` is required at runtime. Workflow tables are migrated on connect
unless `runMigrations: false`. There is no SQLite option — workflow state lives
in Postgres.

## Main exports

`defineWorkflow`, `initWorkflows`, `resetWorkflows`, `getWorkflowsRuntime`,
`getWorkflowsClient`, `registerWorkflows`, `startWorker`,
`sendWorkflowSignal`, `cancelWorkflowRun`, `rerunWorkflowRun`, `withWorkflows`,
`tickWorkflows`, `adaptWorkflowHandle`, `createWorkflowSpec`,
`validateWorkflowsConfig`, and the `WorkflowDefinition`, `WorkflowHandle`,
`WorkflowsConfig`, `OwStep`, `OwRunRecord` types.

## Documentation

- <https://kwiva.js.org>
- [Durable workflows](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/13-workflows.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivaworkflows--durable-execution)
