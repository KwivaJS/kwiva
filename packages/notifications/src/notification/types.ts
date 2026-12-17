// Notification types — the `defineNotification` option/return contract.
//
// A notification is a const-declared unit (suffix `Notification`) that names
// the channels it delivers on and one builder per channel. Builders receive
// the notification data plus the notifiable and return the channel-specific
// content. Identity is the object reference, exactly like `defineMail` /
// `defineEvent` / `defineJob`.

/** The built-in delivery channels. */
export type NotificationChannelName =
  "mail" | "database" | "broadcast" | "webhook";

/**
 * Anything a notification can be addressed to. Only `id` and `email` are
 * part of the contract; a model instance or plain record may carry more
 * fields and still satisfies it structurally.
 */
export interface Notifiable {
  readonly id?: string;
  readonly email?: string;
}

/** Mail content returned by a notification's `mail` builder. */
export interface MailNotificationContent<
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly subject: string;
  readonly render: (data: TData) => string;
  readonly html?: string;
  /** Recipient override; defaults to `notifiable.email`. */
  readonly to?: string;
}

/** Broadcast content returned by a notification's `broadcast` builder. */
export interface BroadcastNotificationContent {
  /** WS topic / broadcast channel name. */
  readonly channel: string;
  /** Optional event name carried in the broadcast message. */
  readonly event?: string;
  readonly payload?: unknown;
}

/** Webhook content returned by a notification's `webhook` builder. */
export interface WebhookNotificationContent {
  readonly url: string;
  readonly payload?: unknown;
  /** Extra request headers; the signature header always wins. */
  readonly headers?: Record<string, string>;
}

/** Builds the mail sent for one notification. */
export type NotificationMailBuilder<
  TData extends Record<string, unknown> = Record<string, unknown>,
> = (data: TData, notifiable: Notifiable) => MailNotificationContent<TData>;

/** Builds the database row persisted for one notification. */
export type NotificationDatabaseBuilder<
  TData extends Record<string, unknown> = Record<string, unknown>,
> = (data: TData, notifiable: Notifiable) => Record<string, unknown>;

/** Builds the broadcast emitted for one notification. */
export type NotificationBroadcastBuilder<
  TData extends Record<string, unknown> = Record<string, unknown>,
> = (data: TData, notifiable: Notifiable) => BroadcastNotificationContent;

/** Builds the webhook POSTed for one notification. */
export type NotificationWebhookBuilder<
  TData extends Record<string, unknown> = Record<string, unknown>,
> = (data: TData, notifiable: Notifiable) => WebhookNotificationContent;

/** Options accepted by `defineNotification`. */
export interface DefineNotificationOptions<
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  /** Channels to deliver on (each needs its builder below). */
  readonly channels: readonly NotificationChannelName[];
  readonly mail?: NotificationMailBuilder<TData>;
  readonly database?: NotificationDatabaseBuilder<TData>;
  readonly broadcast?: NotificationBroadcastBuilder<TData>;
  readonly webhook?: NotificationWebhookBuilder<TData>;
  /** Dispatch delivery through the jobs seam when one is wired. */
  readonly queue?: boolean;
  /** Hold delivery until the ambient transaction commits. */
  readonly afterCommit?: boolean;
}

/** A notification declared by `defineNotification` — the const is its identity. */
export interface NotificationDefinition<
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly kind: "notification";
  readonly channels: readonly NotificationChannelName[];
  readonly queue: boolean;
  readonly afterCommit: boolean;
  readonly mail?: NotificationMailBuilder<TData>;
  readonly database?: NotificationDatabaseBuilder<TData>;
  readonly broadcast?: NotificationBroadcastBuilder<TData>;
  readonly webhook?: NotificationWebhookBuilder<TData>;
}
