// Shared value codec for external drivers — JSON-safe with Date round-trip,
// an explicit `undefined` sentinel and a version tag. The native memory driver
// bypasses this file entirely; only string-valued drivers encode.

const CODEC_TAG = "__kwivaCodec" as const;
const CODEC_VERSION = 1 as const;
const DATE_TAG = "__kwivaDate" as const;
const UNDEFINED_TAG = "__kwivaUndefined" as const;

function tagDates(value: unknown, seen: WeakSet<object>): unknown {
  if (value instanceof Date) {
    return { [DATE_TAG]: value.toISOString() };
  }
  if (Array.isArray(value)) {
    return walk(value, seen, () => value.map((entry) => tagDates(entry, seen)));
  }
  if (typeof value === "object" && value !== null) {
    return walk(value, seen, () => {
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value)) {
        out[key] = tagDates(entry, seen);
      }
      return out;
    });
  }
  return value;
}

/** Enter `value` while building its copy so cycles are rejected up front. */
function walk(
  value: object,
  seen: WeakSet<object>,
  build: () => unknown
): unknown {
  if (seen.has(value)) {
    throw new TypeError("cannot encode cyclic value");
  }
  seen.add(value);
  try {
    return build();
  } finally {
    seen.delete(value);
  }
}

export function serializeValue(value: unknown): string {
  const tagged =
    value === undefined
      ? { [UNDEFINED_TAG]: true }
      : tagDates(value, new WeakSet());
  return JSON.stringify({ [CODEC_TAG]: CODEC_VERSION, value: tagged });
}

function untag(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(untag);
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    if (UNDEFINED_TAG in record && Object.keys(record).length === 1) {
      return undefined;
    }
    if (
      DATE_TAG in record &&
      typeof record[DATE_TAG] === "string" &&
      Object.keys(record).length === 1
    ) {
      return new Date(record[DATE_TAG]!);
    }
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(record)) {
      out[key] = untag(entry);
    }
    return out;
  }
  return value;
}

function isEnvelope(value: unknown): value is { value: unknown } {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record[CODEC_TAG] === CODEC_VERSION &&
    "value" in record &&
    Object.keys(record).length === 2
  );
}

export function deserializeValue(raw: string): unknown {
  const parsed: unknown = JSON.parse(raw);
  // Entries written before the version tag are still readable as legacy payloads.
  return untag(isEnvelope(parsed) ? parsed.value : parsed);
}
