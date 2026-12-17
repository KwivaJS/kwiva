# 03 — Event Contracts and Event Metadata

Status: Phase 3 output.

## 1. Event definition API (verified)

`defineEvent<T>(options: EventOptions<T>): KwivaEvent<T>`
(`packages/events/src/event/define-event.ts`).

| Concern             | Current implementation                                                   |
| ------------------- | ------------------------------------------------------------------------ |
| Declaration         | Executable object; the module const is the identity                      |
| Event name          | Optional `options.name`; otherwise assigned at mount from the const name |
| Schema              | Optional Standard Schema (`~standard`), validated on `emit`/`emitUntil`  |
| Payload type        | TypeScript generic `T extends Record<string, unknown>`                   |
| Metadata            | **None**                                                                 |
| Version             | **None**                                                                 |
| Namespace/ownership | **None** (catalog name is the only key)                                  |
| Serialization       | **None**; handlers receive the live object                               |
| Deserialization     | **None**                                                                 |
| Construction        | Plain object by the caller                                               |
| Publishing          | `event.emit`, `emitUntil`, `emitMany`, `emitIf/Unless`, bus `emit`       |
| Registration        | `bus.register` at mount; catalog is a `Map<string, KwivaEvent>`          |
| Broadcast metadata  | `broadcast*` options consumed by the HTTP bridge                         |

There is no declarative schema object beyond the optional Standard Schema, no
registry of versions, and no runtime representation of the event on the wire.

## 2. Event metadata

Current metadata surface is empty. Everything below is **absent**:

event ID, event name in the payload, version, occurrence/publication
timestamps, tenant, actor/actor type, correlation ID, causation ID, trace ID,
request ID, source, schema ID, delivery attempt, custom metadata.

The only contextual data that reaches a listener is `ListenerContext`
(`name`, `event`, `ctx`, `logger`, `bus`, `attempt`, `source`) and that is
in-process mount state, not event data. `attempt` is always `1` except where a
listener is re-run manually.

### Why this matters

- Two identical payloads are indistinguishable; consumers cannot deduplicate.
- Nothing survives serialization: a queued or remote consumer would lose all
  context.
- Tenant/actor facts cannot be audited or enforced at the event boundary.

### Recommended metadata model (envelope, not payload)

```
EventEnvelope<T> = {
  id: string;              // uuid, generated once at publication
  name: string;            // catalog name
  version: number;         // contract version
  occurredAt: string;      // ISO-8601, event time
  publishedAt: string;     // ISO-8601, enqueue time
  source: string;          // package/app producing it
  tenantId?: string;       // captured at publication, never re-read later
  actor?: { id: string; type: "user" | "service" | "system" };
  correlationId?: string;
  causationId?: string;    // id of the triggering event/command
  traceId?: string;
  schemaId?: string;
  attempt: number;
  payload: T;
}
```

Rules:

1. The envelope is created synchronously at publication from the **current**
   request/context snapshot. It must never be resolved lazily from global state
   at delivery time (stale-tenant hazard).
2. Tenant and actor are data, not authority: consumers that act on them must
   re-authorize against the target resource.
3. Only fields with a consumer are added. `requestId` belongs in trace context,
   not in every event.

## 3. Event taxonomy

Current state: one generic mechanism. There is no distinction between domain
events, integration events, application events and realtime notifications.
`broadcast*` metadata is the only hint of a realtime category, and it is
consumed by `@kwivajs/http`'s websocket bridge, not by the event package itself.

| Category              | Current treatment                        | Required behavior                                                                |
| --------------------- | ---------------------------------------- | -------------------------------------------------------------------------------- |
| Domain event          | Same as anything else                    | In-process, synchronous or after-response; no durability required by default     |
| Integration event     | Same as anything else                    | Must be persisted (outbox) and delivered at-least-once across process boundaries |
| Application event     | Same                                     | In-process notification                                                          |
| Realtime notification | Broadcast metadata passed to HTTP bridge | Delivery mechanism only; never the source of business state                      |

Recommendation: do **not** create four competing abstractions. Keep one
`defineEvent` contract and express the category as delivery policy on the
definition (for example `delivery: "local" | "durable"`), with the envelope
carrying `kind` when it is persisted. Domain and application events stay on the
local path; integration events go through the outbox path.

## 4. Versioning and compatibility

Current state: no version identifier, no schema registry, no upcasting, no
deprecation, no replay. Compatibility is enforced only by the TypeScript
compiler at build time across packages in the same repo; a runtime consumer
(old worker, external integration) has no way to detect a changed contract.

Consequences:

- Adding a required field breaks consumers silently at runtime.
- Removing/renaming a field breaks on the first old message.
- Historical events cannot be replayed because none are stored.
- Two app versions cannot consume the same stream safely.

Recommended policy:

1. `version` in the envelope, starting at `1`.
2. Registry key = `name@version`; one schema per version.
3. Additive changes within a version only (new optional fields).
4. Breaking changes publish a new version; consumers register the versions
   they understand.
5. Upcasters convert `vN` envelopes to `vN+1` at the consumer boundary; the
   handler always sees the latest shape.
6. Unknown versions fail closed into a dead-letter/inbox record, never into a
   handler.
7. Deprecation is explicit metadata; a version is removed only when no
   consumer registers it.

## 5. Findings

| ID    | Severity | Finding                                                                                  | Evidence                                                         |
| ----- | -------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| EV-04 | HIGH     | No event identity, metadata, or versioning                                               | `define-event.ts:74-125`; repo grep for metadata fields          |
| EV-11 | HIGH     | No serialization/deserialization contract; events cannot cross a process boundary intact | handlers receive live references; no codec                       |
| EV-12 | MEDIUM   | No taxonomy; integration events are indistinguishable from local notifications           | one `defineEvent` path                                           |
| EV-13 | MEDIUM   | No multi-tenant or actor context at the event boundary                                   | no fields in `KwivaEvent` or `ListenerContext` beyond mount data |
| EV-14 | MEDIUM   | No compatibility/version policy; runtime consumers cannot detect contract changes        | no version field                                                 |
