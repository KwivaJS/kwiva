// Provider-neutral ops data contract. Panel never imports a provider SDK:
// the app (or boot) supplies an adapter per screen, and a screen without one
// renders a capability badge instead of pretending to have data.

import { redactValue, type AuditLog } from "@kwivajs/audit";

import type { OpsScreen } from "./screens";

export type OpsScreenKey = OpsScreen["key"];

export interface OpsStat {
  readonly label: string;
  readonly value: string | number;
  readonly hint?: string;
  readonly tone?: "default" | "warning" | "danger";
}

export interface OpsRow {
  readonly id: string;
  readonly cells: Readonly<Record<string, string | number | boolean | null>>;
}

export interface OpsSnapshot {
  readonly screen: string;
  readonly available: boolean;
  readonly reason?: string;
  readonly stats: readonly OpsStat[];
  readonly rows: readonly OpsRow[];
  readonly generatedAt: string;
}

export interface OpsContext {
  readonly tenantId?: string;
  readonly actor?: string;
  readonly now?: Date;
}

export type OpsPayload = Pick<OpsSnapshot, "stats" | "rows">;
export type OpsHandler = (ctx: OpsContext) => OpsPayload | Promise<OpsPayload>;

export interface PanelOpsSource {
  available(key: OpsScreenKey): boolean;
  snapshot(key: OpsScreenKey, ctx?: OpsContext): Promise<OpsSnapshot>;
}

/** Compose adapters into one source; missing screens stay explicitly absent. */
export function createOpsSource(
  adapters: Partial<Record<OpsScreenKey, OpsHandler>>
): PanelOpsSource {
  return {
    available: (key) => adapters[key] !== undefined,
    async snapshot(key, ctx = {}) {
      const handler = adapters[key];
      const generatedAt = (ctx.now ?? new Date()).toISOString();
      if (handler === undefined) {
        return {
          screen: key,
          available: false,
          reason: `No adapter installed for ${key}`,
          stats: [],
          rows: [],
          generatedAt,
        };
      }
      const payload = await handler(ctx);
      return { screen: key, available: true, ...payload, generatedAt };
    },
  };
}

/** Audit explorer adapter over the shared audit log (ADR-0142). */
export function auditOps(log: AuditLog): OpsHandler {
  return async (ctx) => {
    const { events } = await log.query({
      ...(ctx.tenantId !== undefined ? { tenantId: ctx.tenantId } : {}),
      limit: 50,
    });
    return {
      stats: [{ label: "Recent events", value: events.length }],
      rows: events.map((event) => ({
        id: event.id,
        cells: {
          actor: event.actor,
          action: event.action,
          subject:
            event.subject.id === undefined
              ? event.subject.type
              : `${event.subject.type}:${event.subject.id}`,
          at: event.at.toISOString(),
        },
      })),
    };
  };
}

/** Health adapter over a composed probe owned by the app/kernel. */
export function healthOps(
  probe: () => Promise<Record<string, string | number | boolean>>
): OpsHandler {
  return async () => {
    const values = await probe();
    return {
      stats: Object.entries(values).map(([label, value]) => ({
        label,
        value: typeof value === "boolean" ? (value ? "ok" : "failing") : value,
        ...(typeof value === "boolean" && !value
          ? { tone: "danger" as const }
          : {}),
      })),
      rows: [],
    };
  };
}

/** Settings adapter: redacted config sections, app-declared only. */
export function settingsOps(
  sections: Record<string, unknown>,
  redact: readonly string[] = ["password", "secret", "token", "key"]
): OpsHandler {
  return () => ({
    stats: [{ label: "Sections", value: Object.keys(sections).length }],
    rows: Object.entries(sections).map(([name, section]) => {
      const safe = redactValue(section, redact);
      return {
        id: name,
        cells: {
          section: name,
          value: typeof safe === "object" ? JSON.stringify(safe) : String(safe),
        },
      };
    }),
  });
}

/** Recent-events adapter over an app-owned ring buffer. */
export function eventsOps(
  recent: () => readonly Record<string, unknown>[]
): OpsHandler {
  return () => {
    const events = recent();
    return {
      stats: [{ label: "Buffered events", value: events.length }],
      rows: events.map((event, index) => ({
        id: String(event["id"] ?? index),
        cells: Object.fromEntries(
          Object.entries(event).map(([key, value]) => [
            key,
            value === null || typeof value === "object"
              ? JSON.stringify(value)
              : String(value),
          ])
        ),
      })),
    };
  };
}
