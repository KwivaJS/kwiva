# @kwivajs/notifications

Multi-channel notifications for Kwiva: declare one notification, deliver it
over mail, database, broadcast and webhook.

Const names end with `Notification`.

## Install

```bash
bun add @kwivajs/notifications
```

## Quick start

```ts
import { defineNotification, notify } from "@kwivajs/notifications";

export const InvoicePaidNotification = defineNotification<{
  invoiceId: string;
  total: number;
}>({
  channels: ["mail", "database", "broadcast", "webhook"],
  mail: (data) => ({
    subject: `Invoice ${data.invoiceId} paid`,
    render: (d) => `We received ${d.total}.`,
  }),
  database: (data, notifiable) => ({
    invoiceId: data.invoiceId,
    userId: notifiable.id,
  }),
  broadcast: (data) => ({
    channel: `billing.${data.invoiceId}`,
    event: "InvoicePaid",
    payload: { total: data.total },
  }),
  webhook: (data) => ({
    url: "https://billing.example.com/hooks/kwiva",
    payload: { invoiceId: data.invoiceId, total: data.total },
  }),
  queue: true,
});

await notify(user, InvoicePaidNotification, {
  invoiceId: "inv-1",
  total: 42,
});
```

A notifiable is anything with an `id` and/or `email`; a model instance or plain
record satisfies it structurally.

## Wiring delivery

The delivery context is empty by default. App boot wires the real pieces; each
field is optional and falls back to the ambient package state:

```ts
import { dispatch } from "@kwivajs/jobs";
import { setNotificationDeliveryContext } from "@kwivajs/notifications";

setNotificationDeliveryContext({
  mail: transport, // default: @kwivajs/mail's configured transport
  database: dbHandle, // default: @kwivajs/data's installed handle
  webhookSecret: process.env.NOTIFICATION_WEBHOOK_SECRET,
  jobs: dispatch, // enables queued delivery + webhook retries
});
```

- **mail** builds a `defineMail` mailable and sends it through the transport.
- **database** inserts into the `notifications` table
  (`NOTIFICATIONS_TABLE`) through a `DatabaseHandle`, or hands the row to a
  custom writer. No database anywhere throws a typed
  `NotificationDeliveryError` (`reason: "missing-context"`).
- **broadcast** publishes to the `@kwivajs/http` WebSocket hub and emits a
  registered `@kwivajs/events` event when the content names one.
- **webhook** POSTs the JSON body with
  `x-kwiva-signature: sha256=<hex>` (HMAC-SHA256 via `crypto.subtle`). It
  requires `webhookSecret`; with `jobs` wired the POST is dispatched as
  `DeliverWebhookJob` (3 tries, exponential backoff) instead of sent inline.

`queue: true` dispatches `notification.deliver` through `jobs` when available,
otherwise defers with `@kwivajs/core`'s after-response scope. `afterCommit: true`
holds delivery until the ambient transaction commits.

## Testing

```ts
import {
  assertNothingSent,
  assertSent,
  assertSentOn,
  fakeNotifications,
  restoreNotifications,
} from "@kwivajs/notifications";

fakeNotifications();
await notify(user, InvoicePaidNotification, data);
assertSent(InvoicePaidNotification);
assertSentOn("mail", (record) => record.notifiable.id === user.id);
restoreNotifications();
```

The fake records channel selection, notifiable and data without touching the
real backends; restore it in `afterEach`.

## What you get

- `defineNotification` with a channel list and one content builder per channel.
- `notify(notifiable, Notification, data)` with channel selection, ordered
  delivery, `queue` and `afterCommit` handling.
- The delivery context seam: `setNotificationDeliveryContext`,
  `getNotificationDeliveryContext`, `resetNotificationDeliveryContext`.
- Testing: `fakeNotifications`, `assertSent`, `assertSentOn`,
  `assertNothingSent`, `restoreNotifications`.

## Integration notes

- Boot wiring (`setNotificationDeliveryContext`) and discovery of
  `src/app/notifications/` are owned by the app integration, not this package.
- The database channel expects a migrated `notifications` table when it uses a
  `DatabaseHandle`; a custom writer can target any table.
- Queued delivery carries the notification object (`notification.deliver`), so
  it needs an in-process queue/worker; a durable engine should receive a
  serializable notification.

## How it fits

`@kwivajs/notifications` depends on `@kwivajs/mail`, `@kwivajs/data`,
`@kwivajs/events`, `@kwivajs/http`, `@kwivajs/jobs` and `@kwivajs/core`. Its
`defineNotification` factory is separate from the Panel's
`definePanelNotification` UI descriptor.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- [Notifications](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/14-notifications.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md)
- <https://kwiva.js.org>
