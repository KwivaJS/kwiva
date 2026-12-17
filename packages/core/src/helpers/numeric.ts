// Numeric coercion helpers.
//
// Values arriving from env vars, query strings or form bodies are strings.
// These parse them once, reject NaN/Infinity, and clamp to a range without
// throwing. `undefined` means "not a usable number" unless a fallback is
// configured.

/** Options shared by `numeric` and `integer`. */
export interface NumericOptions {
  /** Returned when the value cannot be parsed (default `undefined`). */
  fallback?: number;
  /** Lower bound applied after parsing. */
  min?: number;
  /** Upper bound applied after parsing. */
  max?: number;
}

function finite(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function bounded(
  value: number | undefined,
  options: NumericOptions
): number | undefined {
  if (value === undefined) return options.fallback;
  return clamp(
    value,
    options.min ?? Number.NEGATIVE_INFINITY,
    options.max ?? Number.POSITIVE_INFINITY
  );
}

/**
 * Parse a finite number from a number or numeric string, then clamp.
 * `numeric("42") === 42`, `numeric("nope") === undefined`,
 * `numeric("9", { max: 5 }) === 5`.
 */
export function numeric(
  value: unknown,
  options: NumericOptions = {}
): number | undefined {
  return bounded(finite(value), options);
}

/** Like `numeric`, but truncates toward zero (`integer("4.9") === 4`). */
export function integer(
  value: unknown,
  options: NumericOptions = {}
): number | undefined {
  const parsed = finite(value);
  return bounded(
    parsed === undefined ? undefined : Math.trunc(parsed),
    options
  );
}

/** Constrain `value` to the inclusive `[min, max]` range. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
