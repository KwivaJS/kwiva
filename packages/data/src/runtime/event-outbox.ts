// SQL-backed event outbox/inbox on the app's own database.
//
// These stores implement @kwivajs/events' contracts using the ambient Kysely
// connection, so an outbox append inside `transaction()` commits or rolls back
// with the business write. The table bootstrap is idempotent; apps may also
// create the tables in a migration.

import type {
  EventEnvelope,
  EventInboxStatus,
  EventInboxStore,
  EventOutboxRecord,
  EventOutboxStore,
} from "@kwivajs/events";
import { sql } from "kysely";

import { getDb } from "./transaction";

const OUTBOX_DDL = `CREATE TABLE IF NOT EXISTS kwiva_event_outbox (
  seq bigserial PRIMARY KEY,
  id text NOT NULL UNIQUE,
  envelope text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  available_at double precision NOT NULL,
  created_at double precision NOT NULL,
  last_error text,
  status text NOT NULL DEFAULT 'pending'
)`;

const INBOX_DDL = `CREATE TABLE IF NOT EXISTS kwiva_event_inbox (
  consumer text NOT NULL,
  event_id text NOT NULL,
  status text NOT NULL,
  attempts integer NOT NULL DEFAULT 1,
  last_error text,
  at double precision NOT NULL,
  PRIMARY KEY (consumer, event_id)
)`;

let ready: Promise<void> | undefined;

/** Create the outbox/inbox tables once (idempotent). */
export function ensureEventOutboxTables(): Promise<void> {
  ready ??= (async () => {
    await sql.raw(OUTBOX_DDL).execute(getDb());
    await sql.raw(INBOX_DDL).execute(getDb());
  })().catch((error: unknown) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

interface OutboxRow {
  readonly id: string;
  readonly envelope: string;
  readonly attempts: number;
  readonly available_at: number;
  readonly created_at: number;
  readonly last_error: string | null;
}

function decodeOutbox(row: OutboxRow): EventOutboxRecord {
  const envelope = JSON.parse(row.envelope) as EventEnvelope;
  if (typeof envelope?.id !== "string" || typeof envelope?.name !== "string") {
    throw new Error(`event outbox: malformed envelope for row "${row.id}"`);
  }
  return {
    id: row.id,
    envelope,
    attempts: Number(row.attempts),
    availableAt: Number(row.available_at),
    createdAt: Number(row.created_at),
    ...(row.last_error === null ? {} : { lastError: row.last_error }),
  };
}

export interface EventOutboxStoreOptions {
  /** Run the table bootstrap on first use (default `true`). */
  readonly ensureTables?: boolean;
}

/** SQL event outbox on the ambient database connection. */
export function createEventOutboxStore(
  options: EventOutboxStoreOptions = {}
): EventOutboxStore {
  const ensure = async (): Promise<void> => {
    if (options.ensureTables !== false) await ensureEventOutboxTables();
  };
  return {
    async append(record) {
      await ensure();
      await sql`INSERT INTO kwiva_event_outbox
          (id, envelope, attempts, available_at, created_at, status)
        VALUES (${record.id}, ${JSON.stringify(record.envelope)},
          ${record.attempts}, ${record.availableAt}, ${record.createdAt}, 'pending')
        ON CONFLICT (id) DO NOTHING`.execute(getDb());
    },
    async pending(limit, now) {
      await ensure();
      const { rows } = await sql<OutboxRow>`SELECT id, envelope, attempts,
          available_at, created_at, last_error
        FROM kwiva_event_outbox
        WHERE status = 'pending' AND available_at <= ${now}
        ORDER BY seq ASC
        LIMIT ${limit}`.execute(getDb());
      return rows.map(decodeOutbox);
    },
    async markDelivered(id) {
      await ensure();
      await sql`UPDATE kwiva_event_outbox SET status = 'delivered'
        WHERE id = ${id}`.execute(getDb());
    },
    async markRetry(id, attempts, availableAt, error) {
      await ensure();
      await sql`UPDATE kwiva_event_outbox
        SET attempts = ${attempts}, available_at = ${availableAt},
            last_error = ${error}
        WHERE id = ${id}`.execute(getDb());
    },
    async markDead(id, error) {
      await ensure();
      await sql`UPDATE kwiva_event_outbox
        SET status = 'dead', last_error = ${error}
        WHERE id = ${id}`.execute(getDb());
    },
    async size() {
      await ensure();
      const { rows } = await sql<{
        count: number;
      }>`SELECT count(*)::int AS count
        FROM kwiva_event_outbox WHERE status = 'pending'`.execute(getDb());
      return Number(rows[0]?.count ?? 0);
    },
  };
}

/** SQL event inbox on the ambient database connection. */
export function createEventInboxStore(): EventInboxStore {
  const ensure = (): Promise<void> => ensureEventOutboxTables();
  return {
    async begin(consumer, eventId, now = Date.now()) {
      await ensure();
      const { rows } = await sql<{
        consumer: string;
      }>`INSERT INTO kwiva_event_inbox
          (consumer, event_id, status, attempts, at)
        VALUES (${consumer}, ${eventId}, 'processing', 1, ${now})
        ON CONFLICT (consumer, event_id) DO UPDATE
        SET status = 'processing',
            attempts = kwiva_event_inbox.attempts + 1,
            at = ${now}
        WHERE kwiva_event_inbox.status = 'failed'
        RETURNING consumer`.execute(getDb());
      return rows.length > 0;
    },
    async complete(consumer, eventId) {
      await ensure();
      await sql`UPDATE kwiva_event_inbox SET status = 'processed'
        WHERE consumer = ${consumer} AND event_id = ${eventId}`.execute(
        getDb()
      );
    },
    async fail(consumer, eventId, error) {
      await ensure();
      await sql`UPDATE kwiva_event_inbox
        SET status = 'failed', last_error = ${error}
        WHERE consumer = ${consumer} AND event_id = ${eventId}`.execute(
        getDb()
      );
    },
    async status(consumer, eventId) {
      await ensure();
      const { rows } = await sql<{ status: EventInboxStatus }>`SELECT status
        FROM kwiva_event_inbox
        WHERE consumer = ${consumer} AND event_id = ${eventId}`.execute(
        getDb()
      );
      return rows[0]?.status;
    },
  };
}
