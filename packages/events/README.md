# @kwivajs/events

Domain events for Kwiva: typed events, listeners, subscribers, wildcard
patterns, priority ordering, deferred/after-commit delivery and test fakes.

The events package is transport-agnostic. Broadcasting is declared on the event
and mapped onto `@kwivajs/http` channels by `broadcastEvent`.

## Install

```bash
bun add @kwivajs/events
```

## What it owns

- `defineEvent<T>` — a named event with an optional Standard Schema payload
  contract and `emit`, `emitMany`, `emitUntil`, `emitIf`, `emitUnless`, `on`.
- `defineListener` — named listener units discovered from
  `src/app/listeners/` and mounted by the kernel.
- `defineSubscriber` — a subscriber that binds several event handlers.
- The internal event bus installed from `src/config/events.ts`, with wildcard
  `listenPattern`, priority ordering, `once`, deferred and after-commit
  delivery, and an injected queue driver.
- Broadcast declarations: `broadcastOn`, `broadcastAs`, `broadcastWith`,
  `broadcastWhen`, and `channelFor`.
- Event fakes: `fakeEvents`, `fakeFor`, `emittedEvents`, `assertEmitted`,
  `assertEmittedTimes`, `assertListening`, `assertNotEmitted`,
  `assertNothingEmitted`, `restoreEvents`, `resetEvents`.

## Usage

### Define and emit

**Const names end with `Event`:**

```ts
import { defineEvent } from "@kwivajs/events";

type MessagePosted = { roomId: string; messageId: string };

export const MessagePostedEvent = defineEvent<MessagePosted>({
  broadcastOn: [{ private: "chat.room-1" }, "chat.global"],
  broadcastAs: "MessagePosted",
  broadcastWith: (e) => ({ messageId: e.messageId }),
  broadcastWhen: (e) => e.roomId !== "muted",
});

await MessagePostedEvent.emit({ roomId: "room-1", messageId: "m1" });

MessagePostedEvent.on("send-webhook", (e) => {
  // handler
});

MessagePostedEvent.channelFor({ roomId: "room-1", messageId: "m1" });
// → "chat.room-1"
```

An optional `schema` validates payloads before fan-out. `emit` delivers
in-process; `emitUntil` resolves the first non-`undefined` response in
registration order; `emitMany` emits an array in order.

### Listener

**Const names end with `Listener`:**

```ts
import { defineListener } from "@kwivajs/events";
import { MessagePostedEvent } from "../events/message-posted";

export const SendWebhookListener = defineListener({
  on: MessagePostedEvent, // event, catalog name, or `*` pattern
  shouldHandle: (e) => e.roomId !== "muted",
  priority: 10,
  once: false,
  queue: { tries: 3, backoff: "exponential" },
  handle: async (e, ctx) => {
    ctx.logger.info("sending", { name: ctx.name });
  },
  failed: (e, error) => {
    // observe failures
  },
});
```

Defining a listener is inert; `defineApp` discovery mounts it after the app
context is ready. `handle` receives the payload and a `ListenerContext` with
the const name, `AppContext`, logger, bus and attempt.

### Subscriber

```ts
import { defineSubscriber, onEvent } from "@kwivajs/events";

export const BillingSubscriber = defineSubscriber({
  name: "billing",
  events: [
    onEvent(OrderPlacedEvent, (e) => charge(e)),
    onEvent(OrderCancelledEvent, (e) => refund(e)),
  ],
});
```

### Broadcast

```ts
import { emitAndBroadcast } from "@kwivajs/http";

await emitAndBroadcast(MessagePostedEvent, {
  roomId: "room-1",
  messageId: "m1",
});
```

`@kwivajs/events` stays transport-agnostic; `@kwivajs/http` owns the channels.

### Testing

```ts
import { fakeEvents, assertEmitted } from "@kwivajs/events";

const bus = fakeEvents();
await doWork();
assertEmitted(MessagePostedEvent, { roomId: "room-1" });
bus.restore();
```

`@kwivajs/testing` re-exports the same fakes for the in-process harness.

## Main exports

`defineEvent`, `defineListener`, `defineSubscriber`, `emit`, `emitIf`,
`emitUnless`, `emitUntil`, `listen`, `listenPattern`, `eventBus`, `eventList`,
`defer`, `installEventBus`, `getEventBus`, `disposeEventBus`,
`mountEventUnits`, `setTransactionHook`, `setListenerQueueDriver`, the event
fakes, and `validateEventsConfig` / `EventsConfig`.

## Documentation

- <https://kwiva.js.org>
- [Events, listeners and broadcasting](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definelistener)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivaevents--domain-events)
