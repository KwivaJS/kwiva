// The audit log (ADR-0142): append with redaction + hash chaining, query,
// verify, prune. One log per process runtime; Panel mounts it as its audit
// sink instead of keeping a second table or a second redaction path.

import {
  ValidationError,
  currentAuth,
  currentExecutionMetadata,
  currentRequest,
  currentTenant,
} from "@kwivajs/core";

import {
  DEFAULT_AUDIT_CONFIG,
  validateAuditConfig,
  type AuditConfig,
} from "../config";
import {
  AUDIT_GENESIS,
  hashEvent,
  redactValue,
  verifyAuditChain,
  type AuditEvent,
  type AuditInput,
  type ChainVerification,
  type VerifyOptions,
} from "../event";
import { eventOf, rowOf, type AuditRowStore } from "../store";
import {
  cursorFor,
  cursorOffset,
  matchesQuery,
  pageSize,
  storeFilter,
  type AuditPage,
  type AuditQuery,
} from "./query";
import {
  pruneAuditEvents,
  type PruneAuditOptions,
  type PruneAuditResult,
} from "./prune";

export interface AuditLogOptions {
  readonly store: AuditRowStore;
  readonly config?: AuditConfig | Partial<AuditConfig>;
  /** Clock override (tests, imports). */
  readonly now?: () => Date;
  /** Id generator override (tests). */
  readonly id?: () => string;
}

export interface AuditVerifyOptions extends VerifyOptions {
  /** Verify one tenant's chain; omit to verify every chain separately. */
  readonly tenantId?: string;
}

export interface AuditLog {
  readonly enabled: boolean;
  readonly config: AuditConfig;
  /** Append one event; returns undefined when auditing is disabled. */
  record(input: AuditInput): Promise<AuditEvent | undefined>;
  query(filter?: AuditQuery): Promise<AuditPage>;
  list(filter?: AuditQuery): Promise<readonly AuditEvent[]>;
  /** Every matching event, following cursors (the export hook). */
  exportAll(filter?: AuditQuery): Promise<readonly AuditEvent[]>;
  prune(options?: PruneAuditOptions): Promise<PruneAuditResult>;
  verify(options?: AuditVerifyOptions): Promise<ChainVerification>;
}

interface LogDeps {
  readonly store: AuditRowStore;
  readonly config: AuditConfig;
  readonly now: () => Date;
  readonly nextId: () => string;
}

// ---------------------------------------------------------------------------
// Ambient capture
// ---------------------------------------------------------------------------

/** Actor: explicit input, then execution metadata, then auth, then system. */
function actorOf(input: AuditInput): string {
  if (input.actor !== undefined && input.actor !== "") return input.actor;
  const metadata = currentExecutionMetadata();
  const actor = metadata?.actor?.id ?? currentAuth()?.user?.id;
  return actor ?? "system";
}

/** Tenant: explicit input, then the ambient tenant scope. */
function tenantOf(input: AuditInput): string | undefined {
  const tenant = input.tenantId ?? currentTenant()?.tenantId;
  return tenant === undefined || tenant === "" ? undefined : tenant;
}

function clientIp(request: Request | undefined): string | undefined {
  if (request === undefined) return undefined;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded !== null) {
    const first = forwarded.split(",")[0]?.trim();
    if (first !== undefined && first !== "") return first;
  }
  return request.headers.get("x-real-ip") ?? undefined;
}

interface RequestFields {
  readonly requestId?: string;
  readonly ip?: string;
  readonly userAgent?: string;
}

/** Request/execution metadata, gated by the config's capture flags. */
function requestFields(config: AuditConfig): RequestFields {
  const request = currentRequest();
  const requestId =
    currentExecutionMetadata()?.requestId ??
    request?.headers.get("x-request-id") ??
    undefined;
  const ip = config.includeIp ? clientIp(request) : undefined;
  const userAgent =
    config.includeUserAgent && request !== undefined
      ? (request.headers.get("user-agent") ?? undefined)
      : undefined;
  return {
    ...(requestId !== undefined ? { requestId } : {}),
    ...(ip !== undefined ? { ip } : {}),
    ...(userAgent !== undefined ? { userAgent } : {}),
  };
}

function assertInput(input: AuditInput): void {
  if (typeof input.action !== "string" || input.action.trim() === "") {
    throw new ValidationError("audit.action must be a non-empty string");
  }
  if (
    input.subject === undefined ||
    typeof input.subject.type !== "string" ||
    input.subject.type.trim() === ""
  ) {
    throw new ValidationError("audit.subject.type must be a non-empty string");
  }
  if (input.subject.id !== undefined && typeof input.subject.id !== "string") {
    throw new ValidationError("audit.subject.id must be a string");
  }
}

// ---------------------------------------------------------------------------
// Append
// ---------------------------------------------------------------------------

/** In-process append mutex: concurrent records must not fork one chain. */
function createAppendQueue(): <T>(work: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const run = tail.then(work, work);
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
}

async function appendEvent(
  deps: LogDeps,
  input: AuditInput
): Promise<AuditEvent> {
  assertInput(input);
  const { config, store } = deps;
  const tenantId = tenantOf(input);
  const changes =
    input.changes === undefined
      ? undefined
      : redactValue(input.changes, config.redactKeys);
  const last = await store.first({
    tenantId: tenantId ?? "",
    orderBy: "seq",
    direction: "desc",
    limit: 1,
  });
  const seq = typeof last?.["seq"] === "number" ? last["seq"] + 1 : 1;
  const event: AuditEvent = {
    id: deps.nextId(),
    ...(tenantId !== undefined ? { tenantId } : {}),
    actor: actorOf(input),
    action: input.action,
    subject: {
      type: input.subject.type,
      ...(input.subject.id !== undefined ? { id: input.subject.id } : {}),
    },
    ...(changes !== undefined ? { changes } : {}),
    ...requestFields(config),
    at: input.at ?? deps.now(),
    prevHash: typeof last?.["hash"] === "string" ? last["hash"] : AUDIT_GENESIS,
    hash: "",
  };
  const hash = await hashEvent({
    id: event.id,
    ...(event.tenantId !== undefined ? { tenantId: event.tenantId } : {}),
    actor: event.actor,
    action: event.action,
    subjectType: event.subject.type,
    ...(event.subject.id !== undefined ? { subjectId: event.subject.id } : {}),
    ...(event.changes !== undefined ? { changes: event.changes } : {}),
    ...(event.requestId !== undefined ? { requestId: event.requestId } : {}),
    ...(event.ip !== undefined ? { ip: event.ip } : {}),
    ...(event.userAgent !== undefined ? { userAgent: event.userAgent } : {}),
    at: event.at,
    prevHash: event.prevHash,
  });
  const stored: AuditEvent = { ...event, hash };
  await store.add({ ...rowOf(stored), seq });
  return stored;
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

/** Grow the fetch window until a page can be served or the store ends. */
async function readWindow(
  store: AuditRowStore,
  filter: AuditQuery
): Promise<AuditEvent[]> {
  const need = cursorOffset(filter.cursor) + pageSize(filter.limit) + 1;
  let limit = Math.max(need, 100);
  for (;;) {
    const rows = await store.list({
      ...storeFilter(filter),
      orderBy: "at",
      direction: "desc",
      limit,
    });
    const events = rows
      .map(eventOf)
      .filter((event) => matchesQuery(event, filter));
    if (events.length >= need || rows.length < limit) return events;
    limit *= 2;
  }
}

async function queryPage(
  store: AuditRowStore,
  filter: AuditQuery
): Promise<AuditPage> {
  const limit = pageSize(filter.limit);
  const offset = cursorOffset(filter.cursor);
  const events = await readWindow(store, filter);
  const page = events.slice(offset, offset + limit);
  const last = page[page.length - 1];
  const nextCursor =
    events.length > offset + limit && last !== undefined
      ? cursorFor(last, offset + page.length)
      : undefined;
  return {
    events: page,
    ...(nextCursor !== undefined ? { nextCursor } : {}),
  };
}

async function verifyStore(
  store: AuditRowStore,
  options: AuditVerifyOptions
): Promise<ChainVerification> {
  const rows = await store.list({
    ...(options.tenantId !== undefined ? { tenantId: options.tenantId } : {}),
    orderBy: "at",
    direction: "asc",
  });
  const events = rows.map(eventOf);
  if (options.tenantId !== undefined) {
    return verifyAuditChain(
      events,
      options.anchor !== undefined ? { anchor: options.anchor } : {}
    );
  }
  const groups = new Map<string, AuditEvent[]>();
  for (const event of events) {
    const key = event.tenantId ?? "";
    const group = groups.get(key) ?? [];
    group.push(event);
    groups.set(key, group);
  }
  let checked = 0;
  for (const group of groups.values()) {
    const result = await verifyAuditChain(group);
    checked += result.checked;
    if (!result.ok) return { ...result, checked };
  }
  return { ok: true, checked };
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createAuditLog(options: AuditLogOptions): AuditLog {
  const config = validateAuditConfig(options.config ?? DEFAULT_AUDIT_CONFIG);
  const deps: LogDeps = {
    store: options.store,
    config,
    now: options.now ?? (() => new Date()),
    nextId: options.id ?? (() => crypto.randomUUID()),
  };
  const serialized = createAppendQueue();
  const log: AuditLog = {
    enabled: config.enabled,
    config,
    record(input) {
      if (!config.enabled) return Promise.resolve(undefined);
      return serialized(() => appendEvent(deps, input));
    },
    query(filter = {}) {
      return queryPage(deps.store, filter);
    },
    async list(filter = {}) {
      return (await queryPage(deps.store, filter)).events;
    },
    async exportAll(filter = {}) {
      const all: AuditEvent[] = [];
      let cursor: string | undefined;
      for (;;) {
        const page = await queryPage(deps.store, {
          ...filter,
          ...(cursor !== undefined ? { cursor } : {}),
        });
        all.push(...page.events);
        if (page.nextCursor === undefined) break;
        cursor = page.nextCursor;
      }
      return all;
    },
    prune(pruneOptions = {}) {
      return pruneAuditEvents(deps.store, {
        retentionDays: config.retentionDays,
        ...pruneOptions,
      });
    },
    verify(verifyOptions = {}) {
      return verifyStore(deps.store, verifyOptions);
    },
  };
  return log;
}
