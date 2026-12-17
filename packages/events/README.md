# @kwivajs/events

Domain events for Kwiva: typed events, listeners, subscribers, wildcard
patterns, priority ordering, deferred and after-commit delivery, and test
fakes.

The events package is transport-agnostic. Broadcasting is declared on the event
and mapped onto `@kwivajs/http` channels by `broadcastEvent`.

## Install

```bash
bun add @kwivajs/events
```

## Quick start

Const names end with `Event`:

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

## Listeners

Const names end with `Listener`:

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
context is ready. `handle` receives the payload and a context with the const
name, app context, logger, bus and attempt.

## Subscribers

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

## Broadcasting

```ts
import { emitAndBroadcast } from "@kwivajs/http";

await emitAndBroadcast(MessagePostedEvent, {
  roomId: "room-1",
  messageId: "m1",
});
```

`@kwivajs/events` stays transport-agnostic; `@kwivajs/http` owns the channels.

## What you get

- `defineEvent<T>` with an optional Standard Schema payload contract and
  `emit`, `emitMany`, `emitUntil`, `emitIf`, `emitUnless`, `on`.
- `defineListener` and `defineSubscriber`, discovered and mounted by the
  kernel.
- An event bus installed from `src/config/events.ts`, with wildcard patterns,
  priority ordering, `once`, deferred and after-commit delivery, and an
  injected queue driver.
- Broadcast declarations: `broadcastOn`, `broadcastAs`, `broadcastWith`,
  `broadcastWhen`, `channelFor`.
- Event fakes for tests: `fakeEvents`, `fakeFor`, `emittedEvents`,
  `assertEmitted`, `assertEmittedTimes`, `assertListening`,
  `assertNotEmitted`, `assertNothingEmitted`, `restoreEvents`, `resetEvents`.

## Testing

```ts
import { fakeEvents, assertEmitted } from "@kwivajs/events";

const bus = fakeEvents();
await doWork();
assertEmitted(MessagePostedEvent, { roomId: "room-1" });
bus.restore();
```

`@kwivajs/testing` re-exports the same fakes for the in-process harness.

## How it fits

`@kwivajs/events` depends on `@kwivajs/core`. `@kwivajs/http` bridges events to WebSocket channels,
`@kwivajs/notifications` emits registered events, and `@kwivajs/testing`
re-exports the fakes.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Events, listeners and broadcasting](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definelistener)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivaevents--domain-events)
