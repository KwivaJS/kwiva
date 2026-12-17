# 14 — Notifications

A notification is one message that fans out across several channels:
`defineNotification` declares the channels and one content builder per channel,
and `notify(notifiable, Notification, data)` delivers it. The construct follows
the same identity rule as every other unit: the const name **is** the
notification, and it must end with the `Notification` suffix. There is no
string name argument.

```ts
// src/app/notifications/invoice-paid-notification.ts
import { defineNotification } from "@kwivajs/notifications";

export const InvoicePaidNotification = defineNotification({
  channels: ["mail", "database", "broadcast", "webhook"],
  mail: (data: { id: string }, user) => ({
    subject: `Invoice ${data.id} paid`,
    render: () =>
      `Thanks ${user.email ?? "there"}, invoice ${data.id} was paid.`,
  }),
  database: (data, user) => ({
    notifiable_id: user.id,
    type: "invoice-paid",
    payload: JSON.stringify(data),
  }),
  broadcast: (data) => ({
    channel: `invoices.${data.id}`,
    event: "InvoicePaid",
    payload: data,
  }),
  webhook: (data) => ({
    url: "https://example.com/hooks/invoices",
    payload: data,
  }),
});

await notify(user, InvoicePaidNotification, { id: "inv_1" });
```

`defineNotification` validates eagerly: at least one channel, no duplicates, no
unknown channel, and every declared channel has its builder. `queue: true`
dispatches delivery through the jobs seam when one is wired; `afterCommit: true`
holds delivery until the ambient transaction commits.

## Channels

| Channel     | Builder returns                   | Delivery                                                                                                                                                 |
| ----------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mail`      | `{ subject, render, html?, to? }` | A mailable sent over the mail transport (recipient defaults to `notifiable.email`).                                                                      |
| `database`  | `Record<string, unknown>`         | A row inserted into the `notifications` table through the delivery context's database handle, or a custom writer, or `@kwivajs/data`'s installed handle. |
| `broadcast` | `{ channel, event?, payload? }`   | The HTTP broadcast hub plus a registered named event.                                                                                                    |
| `webhook`   | `{ url, payload?, headers? }`     | A signed POST (`x-kwiva-signature: sha256=<hex>`), retried through the jobs dispatcher when one is wired, otherwise sent directly.                       |

`NOTIFICATION_CHANNELS` lists the built-in channels. A custom channel is a
delivery override in the context, not a new string in the channel union.

## The notifiable

Any record with an optional `id` and `email` satisfies `Notifiable`
structurally. A model instance works. Channel builders receive the notifiable
so they can route (mail address, database key, broadcast topic, webhook URL).

## Delivery context

`@kwivajs/notifications` never imports the database, mail or jobs engines itself.
Boot installs the real pieces:

```ts
setNotificationDeliveryContext({
  database, // DatabaseHandle or a custom writer
  webhookSecret, // HMAC key
  jobs: dispatch, // queue + webhook retries
  mail, // optional; the ambient mail transport is the fallback
  broadcast, // optional custom sink
  webhook, // optional custom sender
  deliver, // optional override (the fakes use this)
});
```

`getNotificationDeliveryContext()` reads it and
`resetNotificationDeliveryContext()` clears it at shutdown. The shared boot
seam wires the database, jobs dispatcher and a secret from
`notifications.webhookSecret` or `NOTIFICATION_WEBHOOK_SECRET`; mail falls back
to the configured transport at delivery time so boot never fails when mail is
not configured.

## The database channel

The package does not own a model. It writes to the conventional
`notifications` table (`NOTIFICATIONS_TABLE`) through Kysely, so the app owns
the migration and therefore the columns. A minimal table:

```ts
defineMigration("create_notifications_table", (db) => {
  db.createTable("notifications", (t) => {
    t.id().primary();
    t.addColumn("notifiable_id", (c) => c.uuid().index());
    t.addColumn("type", (c) => c.string());
    t.addColumn("payload", (c) => c.json());
    t.addColumn("read_at", (c) => c.dateTime().optional());
    t.timestamps();
  });
});
```

A custom `NotificationDatabaseWriter` can write a different table or shape
without changing the notification definition.

## Webhooks

The JSON body is signed with HMAC-SHA256 and sent in
`WEBHOOK_SIGNATURE_HEADER` (`x-kwiva-signature`) as `sha256=<hex>`.
`signWebhook(body, secret)` is exported for receivers and tests.
`DeliverWebhookJob` carries a retryable POST through the jobs dispatcher; a
non-2xx response raises `NotificationDeliveryError` with the `webhook` channel,
so job retries and failure records behave like any other job.

## Testing

```ts
import {
  fakeNotifications,
  assertSent,
  assertSentOn,
  assertNothingSent,
  restoreNotifications,
} from "@kwivajs/notifications";

fakeNotifications();
await notify(user, InvoicePaidNotification, { id: "inv_1" });
assertSent(InvoicePaidNotification, (record) => record.data.id === "inv_1");
assertSentOn("mail");
assertNothingSent(); // only when nothing was delivered
restoreNotifications();
```

Fakes intercept every channel through the context's `deliver` override and
record `{ notification, notifiable, channel, data }`.

## Panel boundary

`defineNotification` is the application notification. Panel's
`definePanelNotification` is an admin-UI descriptor (how a notification is
displayed in the panel). Panel should consume this package for delivery rather
than maintain a second delivery path; the two constructs are documented
separately and must not be merged.

## Related docs

- `06-package-map.md#kwivanotifications`
- `07-feature-catalog.md#defineNotification`
- `11-server.md#health-checks` (the other boot-mounted infrastructure)
