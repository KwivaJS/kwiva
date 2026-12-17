// Breaker state machine (ADR-0146): pure transitions shared by the
// process-local breaker and its optional cache-backed mode.
//
// A record is the whole observable state: `state`, consecutive `failures`,
// when it last `openedAt`, in-flight half-open `probes`, and a `generation`
// fence. Every transition bumps the generation, so a slow probe can never
// settle a state that was already replaced by another probe or process.

/** Lifecycle states of a circuit breaker. */
export type BreakerState = "closed" | "open" | "half-open";

/** One breaker's state as observed (process-local or decoded from a cache). */
export interface BreakerRecord {
  state: BreakerState;
  /** Consecutive failures while closed (a success resets it). */
  failures: number;
  /** Epoch ms of the last trip; 0 unless open. */
  openedAt: number;
  /** In-flight half-open probes. */
  probes: number;
  /** Bumped on every transition; fences stale probes. */
  generation: number;
}

/** A fresh closed breaker. */
export function initialBreakerRecord(): BreakerRecord {
  return {
    state: "closed",
    failures: 0,
    openedAt: 0,
    probes: 0,
    generation: 0,
  };
}

/** One call's admission: whether it runs and as what kind of call. */
export interface Admission {
  admitted: boolean;
  /** True when this call is a half-open probe (its outcome closes/reopens). */
  probe: boolean;
  /** The record to persist (a probe claim increments `probes`). */
  record: BreakerRecord;
}

/**
 * Decide whether a call may run at `now`: reconcile an expired open state to
 * half-open, admit closed calls, and claim a probe slot while half-open.
 */
export function admit(
  record: BreakerRecord,
  now: number,
  resetMs: number,
  halfOpenLimit: number
): Admission {
  let current = record;
  if (current.state === "open" && now - current.openedAt >= resetMs) {
    current = {
      ...current,
      state: "half-open",
      openedAt: 0,
      probes: 0,
      generation: current.generation + 1,
    };
  }
  if (current.state === "closed") {
    return { admitted: true, probe: false, record: current };
  }
  if (current.state === "half-open" && current.probes < halfOpenLimit) {
    return {
      admitted: true,
      probe: true,
      record: { ...current, probes: current.probes + 1 },
    };
  }
  return { admitted: false, probe: false, record: current };
}

/**
 * Apply one call's outcome. A probe settles only its own generation; a normal
 * call only counts while the breaker is still closed. A failure at the
 * threshold (or any failed probe) opens the breaker for a fresh cool-down.
 */
export function settle(
  record: BreakerRecord,
  admission: Admission,
  ok: boolean,
  now: number,
  threshold: number
): BreakerRecord {
  if (admission.probe) {
    if (record.generation !== admission.record.generation) return record;
    if (ok) {
      return {
        ...record,
        state: "closed",
        failures: 0,
        openedAt: 0,
        probes: 0,
        generation: record.generation + 1,
      };
    }
    return {
      ...record,
      state: "open",
      openedAt: now,
      probes: 0,
      generation: record.generation + 1,
    };
  }
  if (record.state !== "closed") return record;
  if (ok) return record.failures === 0 ? record : { ...record, failures: 0 };
  const failures = record.failures + 1;
  if (failures < threshold) return { ...record, failures };
  return {
    ...record,
    state: "open",
    failures,
    openedAt: now,
    probes: 0,
    generation: record.generation + 1,
  };
}

/** Stable string form stored in a shared driver (array keeps key order fixed). */
export function encodeBreakerRecord(record: BreakerRecord): string {
  return JSON.stringify([
    record.state,
    record.failures,
    record.openedAt,
    record.probes,
    record.generation,
  ]);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Decode a stored record; undefined when the payload is absent or invalid. */
export function decodeBreakerRecord(raw: unknown): BreakerRecord | undefined {
  if (typeof raw !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed) || parsed.length !== 5) return undefined;
  const [state, failures, openedAt, probes, generation] = parsed as unknown[];
  if (state !== "closed" && state !== "open" && state !== "half-open") {
    return undefined;
  }
  if (
    !isFiniteNumber(failures) ||
    !isFiniteNumber(openedAt) ||
    !isFiniteNumber(probes) ||
    !isFiniteNumber(generation)
  ) {
    return undefined;
  }
  return { state, failures, openedAt, probes, generation };
}
