# Durable workflows

`@kwiva/workflows` adds durable, resumable execution to Kwiva. It wraps
OpenWorkflow (ADR-0140) behind the normal factory surface. Use a workflow when
work must survive a crash or deploy, pause for hours or months, wait for a
signal, or replay steps deterministically. Use `defineJob` for ordinary queued
work.

## Definition

```ts
// src/app/workflows/send-welcome-email.ts
import { defineWorkflow } from "@kwiva/workflows";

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

- The const name is the Kwiva identity; `name` is the **durable identity**.
  Changing either while runs are in flight orphans those runs.
- `input`, `step`, `version`, and `run` are passed to the handler. `step` is
  OpenWorkflow's API unchanged: `run`, `sleep`, `runWorkflow`, `sendSignal`,
  `waitForSignal`.
- **Determinism:** side effects and non-deterministic values belong inside
  `step.run`. Step names are stable identifiers; duplicate names are indexed
  as `name:1`, `name:2`. Step outputs must be JSON-serializable.
- `version` plus conditional handler code preserves replay of in-flight runs
  across deployments.

## Configuration

```ts
// src/config/workflows.ts
import { defineConfig, env } from "@kwiva/core";

export default defineConfig({
  backend: "postgres",
  postgres: { url: env("DATABASE_URL"), schema: "openworkflow" },
  worker: { concurrency: 10, leaseDurationMs: 30_000 },
});
```

`postgres.url` is required at runtime. Migrations for the workflow tables run
on connect unless `runMigrations: false`. There is no SQLite option and no
SQLite file: workflow state lives in Postgres.

## Starting and controlling runs

```ts
const handle = await SendWelcomeEmailWorkflow.start({ userId: "1" });
const result = await handle.result({ timeoutMs: 60_000 });

await cancelWorkflowRun(handle.workflowRun.id);
await rerunWorkflowRun(handle.workflowRun.id, { fromStep: "fetch-user" });
await sendWorkflowSignal({
  signal: `approval:${orderId}`,
  data: { approved: true },
});
```

`start` accepts OpenWorkflow run options (`availableAt`, `deadlineAt`,
`idempotencyKey`). `schedule(input, { cron, id?, timezone? })` persists a
recurring schedule. `handle.result()` polls until the run reaches a terminal
status.

## Worker process

```bash
kwiva workflows:work                 # discovers src/app/workflows/**
kwiva workflows:work --concurrency=4
```

The command loads app config, registers discovered workflows, starts polling,
and stops the worker and backend on SIGINT/SIGTERM. It does not auto-start in
`kwiva dev` because a polling worker has side effects. Run it as a separate
process (or container) against the same Postgres database.

## Testing

```ts
import { defineWorkflow, withWorkflows } from "@kwiva/workflows";

test("send welcome email", async () => {
  await withWorkflows([SendWelcomeEmailWorkflow], async () => {
    const handle = await SendWelcomeEmailWorkflow.start({ userId: "1" });
    expect(await handle.result({ timeoutMs: 5_000 })).toEqual({ userId: "1" });
  });
});
```

`withWorkflows` installs an in-memory backend and a real worker, then disposes
both. The backend is a test-only fake — production state is always Postgres.
Use `autostart: false` plus `tickWorkflows(handle)` when a test needs explicit
control over polling.

## API surface

| Symbol                                                        | Purpose                             |
| ------------------------------------------------------------- | ----------------------------------- |
| `defineWorkflow`                                              | Declare a durable workflow          |
| `initWorkflows`, `resetWorkflows`                             | Explicit runtime lifecycle          |
| `getWorkflowsRuntime`, `getWorkflowsClient`                   | Access the installed runtime/client |
| `registerWorkflows`                                           | Register discovered definitions     |
| `startWorker`                                                 | Start the polling worker            |
| `sendWorkflowSignal`, `cancelWorkflowRun`, `rerunWorkflowRun` | Control runs                        |
| `withWorkflows`, `tickWorkflows`                              | Isolated test harness               |
| `WorkflowsConfig`, `validateWorkflowsConfig`                  | Config section contract             |
