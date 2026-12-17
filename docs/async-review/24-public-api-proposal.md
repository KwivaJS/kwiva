# 24 — Public API Proposal

Status: Phase 21 output. Every example targets the architecture of doc 23.
Names are proposals; semantics are the point.

## 1. Events

### 1.1 Defining an event

```ts
import { defineEvent } from "@kwivajs/events";

export interface UserRegisteredPayload {
  userId: string;
  email: string;
}

export const UserRegistered = defineEvent<UserRegisteredPayload>({
  name: "user.registered",
  schema: userRegisteredSchema, // Standard Schema
  delivery: "local", // default: in-process
});
```

### 1.2 Defining a versioned event

```ts
export const OrderPlacedV1 = defineEvent<OrderPlacedV1Payload>({
  name: "order.placed",
  version: 1,
  schema: orderPlacedV1,
  delivery: "durable",
});

export const OrderPlaced = defineEvent<OrderPlacedV2Payload>({
  name: "order.placed",
  version: 2,
  schema: orderPlacedV2,
  delivery: "durable",
  upcast: {
    1: (v1: OrderPlacedV1Payload): OrderPlacedV2Payload => ({
      ...v1,
      currency: "USD", // field added in v2
    }),
  },
});
```

### 1.3 Publishing an event

```ts
import { emit, publish } from "@kwivajs/events";

// Local: awaited in-process delivery
await emit(UserRegistered, { userId, email });

// Reliable integration event: outbox row in the caller's transaction
await publish(OrderPlaced, { orderId, total: 4200, currency: "USD" });
```

### 1.4 Registering listeners

```ts
import { defineListener } from "@kwivajs/events";

export const SendWelcomeEmail = defineListener({
  on: UserRegistered,
  priority: 10,
  handle: async (event, ctx) => {
    await ctx.ctx?.services.mail.send("welcome", event.payload.email);
  },
});

export const SendReceipt = defineListener({
  on: OrderPlaced,
  queue: { name: "mail", tries: 5, backoff: "exponential" },
  idempotency: "event", // inbox dedupe by envelope id
  handle: async (event, ctx) => {
    await mail.send("receipt", event.payload);
  },
});
```

### 1.5 Sequential and parallel listener execution

```ts
export const PaymentCaptured = defineEvent<PaymentPayload>({
  name: "payment.captured",
  dispatch: "sequential", // default "parallel": each listener awaited in order
});

export const AuditLog = defineListener({
  on: PaymentCaptured,
  priority: 100, // runs first in sequential mode
  handle: async (event) => audit.record(event),
});
```

In parallel mode all listeners run concurrently and every failure is reported
(as an `AggregateError`); in sequential mode the first failure stops the chain.

### 1.6 Transaction-aware publication

```ts
import { transaction } from "@kwivajs/data";
import { emit, publish } from "@kwivajs/events";

await transaction(async () => {
  const order = await orders.insert({ ... });
  // Outbox row commits or rolls back with the order
  await publish(OrderPlaced, { orderId: order.id, ... });
  // Local listener held until commit; dropped on rollback
  await emit(UserRegistered, { userId: order.userId, ... }, { afterCommit: true });
});
```

### 1.7 Event-triggered jobs

```ts
export const QueueReceipt = defineListener({
  on: OrderPlaced,
  handle: async (event) => {
    await dispatch(SendReceipt, event.payload, {
      metadata: event.metadata, // tenant/actor/trace travel with the job
      idempotencyKey: `receipt:${event.payload.orderId}`,
    });
  },
});
```

### 1.8 Event-triggered workflows

```ts
export const EscalateTicket = defineWorkflow(
  {
    name: "ticket.escalation",
    version: "2",
    schema: escalationInput,
    triggerOn: TicketEscalated, // mounted by the runtime through the bus
  },
  async ({ input, step }) => {
    /* ... */
  }
);
```

The runtime starts one run per event with `idempotencyKey = envelope.id`, so a
redelivered event cannot start a second run.

## 2. Jobs

### 2.1 Defining a job

```ts
import { defineJob } from "@kwivajs/jobs";

export const SendReceipt = defineJob({
  name: "mail.send-receipt",
  input: receiptSchema,
  queue: "mail",
  handler: async (input, ctx) => {
    await mail.send("receipt", input, { signal: ctx.signal });
  },
});
```

### 2.2 Dispatching immediately

```ts
await dispatch(SendReceipt, { orderId, email });
await dispatchMany(SendReceipt, receipts);
await dispatchSync(SendReceipt, receipt); // explicit inline execution
```

### 2.3 Dispatching to a named queue

```ts
await dispatch(SendReceipt, receipt, { queue: "mail-low", priority: 5 });
```

### 2.4 Scheduling a job

```ts
await dispatch(SendReceipt, receipt, { delayMs: 60_000 });
await dispatchAt(SendReceipt, receipt, new Date("2026-12-31T23:59:00Z"));

// Recurring work stays a task:
export const NightlyCleanup = defineTask({
  schedule: "0 3 * * *",
  handler: async ({ logger }) => cleanup(logger),
});
```

### 2.5 Configuring retries

```ts
export const ChargeCard = defineJob({
  name: "billing.charge",
  input: chargeSchema,
  retries: {
    max: 5,
    backoff: {
      type: "exponential",
      baseMs: 1_000,
      maxMs: 30_000,
      jitter: true,
    },
    retryOn: (error) =>
      error instanceof RetryableError || error instanceof TimeoutError,
  },
  timeoutMs: 20_000,
  handler: async (input, ctx) => gateway.charge(input, { signal: ctx.signal }),
});
```

### 2.6 Configuring concurrency

```ts
export const SyncWorkspace = defineJob({
  name: "workspace.sync",
  concurrency: { key: (input) => `workspace:${input.workspaceId}`, limit: 1 },
  handler: async (input) => syncWorkspace(input),
});

startWorker({
  concurrency: 16,
  queues: { mail: 8, default: 8 }, // per-queue pools
  leaseMs: 30_000,
  shutdownGraceMs: 10_000,
});
```

### 2.7 Implementing idempotent handlers

```ts
export const SendReceipt = defineJob({
  name: "mail.send-receipt",
  input: receiptSchema,
  idempotencyKey: (input) => `receipt:${input.orderId}`,
  handler: async (input, ctx) => {
    // The framework guarantees the key is stable across retries; the effect
    // guard is still the handler's job.
    const claimed = await db
      .insert("sent_receipts")
      .values({ key: ctx.idempotencyKey, orderId: input.orderId })
      .onConflictDoNothing()
      .returning("id");
    if (claimed.length === 0) return "already sent";
    return mail.send("receipt", input, { signal: ctx.signal });
  },
});
```

### 2.8 Cancelling and inspecting jobs

```ts
const job = await getJob(id); // status, attempts, lastError, timeline
await cancelJob(id); // pending or running (abort + release)
const failed = await listJobs({
  queue: "mail",
  status: "failed",
  tenantId,
  limit: 20,
});
await retryJob(failed[0].id); // audited admin action
```

## 3. Workflows

### 3.1 Defining a workflow

```ts
import { defineWorkflow } from "@kwivajs/workflows";

export const TicketEscalation = defineWorkflow(
  {
    name: "ticket.escalation",
    version: "2",
    schema: escalationInput,
    retryPolicy: { maximumAttempts: 3 },
    concurrency: { key: (input) => `tenant:${input.tenantId}`, limit: 2 },
  },
  async ({ input, step, run }) => {
    const ticket = await step.run("load", () => loadTicket(input.ticketId));
    return ticket;
  }
);
```

### 3.2 Triggering a workflow

```ts
const handle = await TicketEscalation.start(
  { ticketId, tenantId },
  {
    idempotencyKey: `escalate:${ticketId}`,
    deadlineAt: new Date(Date.now() + 3_600_000),
  }
);
const result = await handle.result({ timeoutMs: 60_000 });
```

### 3.3 Executing steps

```ts
const ticket = await step.run("load-ticket", () => loadTicket(input.ticketId));
const customer = await step.run("load-customer", () =>
  loadCustomer(ticket.customerId)
);
```

### 3.4 Configuring step retries

```ts
await step.run(
  {
    name: "charge-card",
    retryPolicy: {
      maximumAttempts: 5,
      initialInterval: "1s",
      backoffCoefficient: 2,
    },
  },
  () => chargeCard(input.payment)
);
```

Steps are at-least-once: keep external side effects idempotent (use a stable
key such as `run.id + step name`).

### 3.5 Parallel steps

```ts
const [invoice, label] = await Promise.all([
  step.run("invoice", () => createInvoice(input)),
  step.run("label", () => createLabel(input)),
]);
```

### 3.6 Conditional branches

```ts
const risk = await step.run("risk", () => score(input));
if (risk > 0.8) {
  await step.run("manual-review", () => queueReview(input));
} else {
  await step.run("auto-approve", () => approve(input));
}
```

### 3.7 Durable waits

```ts
await step.sleep("cool-off", "24h"); // parked, not held by a worker
```

### 3.8 Waiting for events

```ts
const approval = await step.waitForSignal<{ by: string; approved: boolean }>({
  name: "approval",
  signal: `ticket:${input.ticketId}`,
  timeout: "7d",
});
if (approval === null) return "timed-out";
if (!approval.data.approved) return "rejected";
```

A webhook or UI handler sends it:

```ts
await sendWorkflowSignal({
  signal: `ticket:${ticketId}`,
  data: { by, approved },
  idempotencyKey,
});
```

### 3.9 Cancellation

```ts
await cancelWorkflowRun(run.id);
```

The engine marks the run canceled; a running replay stops writing new step
attempts. Cancellation is not compensation: steps already completed stay
completed.

### 3.10 Failure recovery

```ts
try {
  await step.run("apply", () => applyEscalation(ticket));
} catch (error) {
  await step.run("record-failure", () => recordFailure(ticket, error));
  throw error; // workflow retry policy or terminal failure
}
```

The engine replays from step history on the next attempt; completed steps are
not re-run.

### 3.11 Compensation

```ts
import { useCompensation } from "@kwivajs/workflows";

const compensate = useCompensation(step);
const reservation = await step.run("reserve", () => reserveStock(input));
compensate.add(() =>
  step.run("release-stock", () => releaseStock(reservation))
);
const payment = await step.run("charge", () => charge(input));
compensate.add(() => step.run("refund", () => refund(payment)));
// If any later step throws, compensations run in reverse: refund, then release.
```

Compensations are durable steps; a failed compensation follows its own retry
policy and is recorded for manual intervention.
