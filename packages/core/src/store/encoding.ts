// Shared value encoding — JSON-safe with Date round-trip and an explicit
// `undefined` sentinel (JSON.stringify would otherwise drop undefined).

const DATE_TAG = "__kwivaDate" as const;
const UNDEFINED_TAG = "__kwivaUndefined" as const;

function tagDates(value: unknown): unknown {
  if (value instanceof Date) {
    return { [DATE_TAG]: value.toISOString() };
  }
  if (Array.isArray(value)) return value.map(tagDates);
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = tagDates(entry);
    }
    return out;
  }
  return value;
}

export function serializeValue(value: unknown): string {
  if (value === undefined) return JSON.stringify({ [UNDEFINED_TAG]: true });
  return JSON.stringify(tagDates(value));
}

function untagDates(value: unknown): unknown {
  if (
    typeof value === "object" &&
    value !== null &&
    DATE_TAG in value &&
    typeof (value as Record<string, unknown>)[DATE_TAG] === "string" &&
    Object.keys(value).length === 1
  ) {
    return new Date((value as Record<string, string>)[DATE_TAG]!);
  }
  if (Array.isArray(value)) return value.map(untagDates);
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = untagDates(entry);
    }
    return out;
  }
  return value;
}

export function deserializeValue(raw: string): unknown {
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed === "object" &&
    parsed !== null &&
    UNDEFINED_TAG in parsed &&
    Object.keys(parsed).length === 1
  ) {
    return undefined;
  }
  return untagDates(parsed);
}
