// Event outbox / inbox contracts.
//
// The outbox makes "committed but not published" impossible: an envelope is
// appended in the caller's transaction and a relay delivers it afterwards
// (at-least-once). The inbox makes redelivery safe: a consumer records the
// envelope id before processing and skips duplicates.
//
// Stores are persistence adapters. `@kwivajs/events` ships in-memory
// implementations; a SQL adapter lives where the app's database does.

import type { EventEnvelope } from "../event/envelope";

/** One durable publication row. */
export interface EventOutboxRecord {
  /** Envelope id (one row per event). */
  readonly id: string;
  readonly envelope: EventEnvelope;
  /** Failed delivery attempts so far. */
  readonly attempts: number;
  /** Epoch ms when the relay may try again. */
  readonly availableAt: number;
  readonly createdAt: number;
  readonly lastError?: string;
}

/** Persistence for pending publications. */
export interface EventOutboxStore {
  /** Append a row (call inside the business transaction). */
  append(record: EventOutboxRecord): Promise<void>;
  /** Rows due at `now`, oldest first. */
  pending(limit: number, now: number): Promise<EventOutboxRecord[]>;
  /** The relay delivered it; the row may be retained or removed. */
  markDelivered(id: string): Promise<void>;
  /** Record a failed attempt and its next availability. */
  markRetry(
    id: string,
    attempts: number,
    availableAt: number,
    error: string
  ): Promise<void>;
  /** Give up after the configured attempts. */
  markDead(id: string, error: string): Promise<void>;
  /** Rows not yet delivered or dead (operational visibility). */
  size(): Promise<number>;
}

/** Consumer-side dedupe state. */
export type EventInboxStatus = "processing" | "processed" | "failed";

/** Per-consumer record of which envelopes were handled. */
export interface EventInboxStore {
  /**
   * Atomically start handling `eventId` for `consumer`. Resolves `true` the
   * first time and `false` for a duplicate (already processing/processed).
   */
  begin(consumer: string, eventId: string, now?: number): Promise<boolean>;
  /** Mark the work done. */
  complete(consumer: string, eventId: string): Promise<void>;
  /** Record a failure (the row stays for retry/visibility). */
  fail(consumer: string, eventId: string, error: string): Promise<void>;
  /** Current status, for inspection. */
  status(
    consumer: string,
    eventId: string
  ): Promise<EventInboxStatus | undefined>;
}
