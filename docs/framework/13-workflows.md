# Durable workflows

`@kwivajs/workflows` adds durable, resumable execution to Kwiva. It wraps
OpenWorkflow (ADR-0140) behind the normal factory surface. Use a workflow when
work must survive a crash or deploy, pause for hours or months, wait for a
signal, or replay steps deterministically. Use `defineJob` for ordinary queued
work.

## Definition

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
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  backend: "postgres", // or "pglite"
  postgres: { url: env("DATABASE_URL"), schema: "openworkflow" },
  worker: { concurrency: 10, leaseDurationMs: 30_000 },
});
```

Two durable backends exist. `postgres` connects to a standalone server
(`postgres.url` is required). `pglite` reuses the app's embedded database:
the PGLite instance is injected at init (`initWorkflows(section, { pglite })`),
so no URL is needed and `kwiva dev`/tests run workflows hermetically. In both
cases migrations run unless `runMigrations: false`; the `pglite` schema is the
same upstream OpenWorkflow schema, so a database can move between the two.
There is no SQLite option: workflow state always lives in Postgres semantics.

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
and stops the worker and backend on SIGINT/SIGTERM.

`kwiva dev` also runs one in-process worker (on the `pglite` backend by
default), so a developer sees workflows execute without a second terminal.
Production keeps the worker separate: run `kwiva workflows:work` as its own
process (or container) against the same database so web replicas do not each
poll.

## Testing

```ts
import { defineWorkflow, withWorkflows } from "@kwivajs/workflows";

test("send welcome email", async () => {
  await withWorkflows([SendWelcomeEmailWorkflow], async () => {
    const handle = await SendWelcomeEmailWorkflow.start({ userId: "1" });
    expect(await handle.result({ timeoutMs: 5_000 })).toEqual({ userId: "1" });
  });
});
```

`withWorkflows` installs an in-memory backend and a real worker, then disposes
both. The backend is a test-only fake; durable state lives in Postgres or the
embedded PGLite, which the helpdesk example exercises directly.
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
