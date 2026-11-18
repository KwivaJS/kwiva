// Shared option-validation helpers (single home for the validation ladders
// used by defineJob, startWorker, and job middleware). Each helper throws
// `TypeError` on a malformed option; messages are preserved verbatim.

/** Throw when `value` is not a function. `message` is the full error text. */
export function assertFunction(value: unknown, message: string): void {
  if (typeof value !== "function") throw new TypeError(message);
}

/** Throw when `value` is an empty string. */
export function assertNonEmptyString(value: string, label: string): void {
  if (value.length === 0) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
}

/** Throw when `value` is not an integer `>= min`. */
export function assertIntegerAtLeast(
  value: number,
  min: number,
  label: string,
  options: { minText?: string; includeValue?: boolean } = {}
): void {
  if (!Number.isInteger(value) || value < min) {
    const minText = options.minText ?? String(min);
    const got = options.includeValue === false ? "" : `, got ${String(value)}`;
    throw new TypeError(`${label} must be an integer >= ${minText}${got}`);
  }
}

/** Throw when `value` is not a positive integer. */
export function assertPositiveInteger(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new TypeError(
      `${label} must be a positive integer, got ${String(value)}`
    );
  }
}

/** Throw when `value` is not a finite number `>= min`. */
export function assertNumberAtLeast(
  value: number,
  min: number,
  label: string
): void {
  if (!Number.isFinite(value) || value < min) {
    throw new TypeError(
      `${label} must be a number >= ${String(min)}, got ${String(value)}`
    );
  }
}

/** Throw when `value` is not a finite number. */
export function assertFiniteNumber(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new TypeError(
      `${label} must be a finite number, got ${String(value)}`
    );
  }
}

/** Throw when `value` is not a finite number `> 0`. */
export function assertPositiveNumber(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError(`${label} must be > 0`);
  }
}
