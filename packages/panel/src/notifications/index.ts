// Notification fanout and preference gating. Channel adapters are supplied by
// the app (toast, mail, broadcast); Panel never imports a provider engine.

import type { PanelCollection } from "../persistence/collection";
import { pushNotification } from "../persistence/stores";

export interface PanelNotificationEvent {
  readonly userId: string;
  readonly kind: string;
  readonly title: string;
  readonly body?: string;
  /** Requested channels (`toast`, `mail`, `broadcast`, `digest`, …). */
  readonly channels?: readonly string[];
  readonly tenantId?: string;
}

export interface NotificationChannel {
  send(event: PanelNotificationEvent): unknown;
}

export interface NotificationService {
  /** Deliver enabled channels and return the ones actually sent. */
  notify(event: PanelNotificationEvent): Promise<readonly string[]>;
}

/** Channel allowlist from `{kind}.{channel}` preferences (default on). */
export function shouldNotify(
  event: Pick<PanelNotificationEvent, "kind" | "channels">,
  preferences: Readonly<Record<string, boolean>>
): readonly string[] {
  return (event.channels ?? []).filter(
    (channel) => preferences[`${event.kind}.${channel}`] !== false
  );
}

export interface NotificationServiceOptions {
  /** Notification center storage; absent keeps delivery only. */
  readonly store?: PanelCollection;
  /** Delivered channels; a channel without an adapter is skipped. */
  readonly channels?: Readonly<Record<string, NotificationChannel>>;
  /** Per-event preference lookup (user settings). */
  readonly preferences?: (
    event: PanelNotificationEvent
  ) =>
    | Readonly<Record<string, boolean>>
    | Promise<Readonly<Record<string, boolean>>>;
  /** `digest` channels are stored but not sent immediately. */
  readonly digest?: "off" | "daily" | "weekly";
}

export function createNotificationService(
  options: NotificationServiceOptions = {}
): NotificationService {
  const digest = options.digest ?? "off";
  return {
    async notify(event) {
      const preferences = (await options.preferences?.(event)) ?? {};
      const selected = shouldNotify(event, preferences);
      if (options.store !== undefined) {
        await pushNotification(options.store, {
          userId: event.userId,
          kind: event.kind,
          title: event.title,
          ...(event.body !== undefined ? { body: event.body } : {}),
          ...(event.tenantId !== undefined ? { tenantId: event.tenantId } : {}),
        });
      }
      const delivered: string[] = [];
      for (const channel of selected) {
        if (channel === "digest" && digest !== "off") {
          delivered.push(channel);
          continue;
        }
        const adapter = options.channels?.[channel];
        if (adapter === undefined) continue;
        await adapter.send(event);
        delivered.push(channel);
      }
      return delivered;
    },
  };
}
