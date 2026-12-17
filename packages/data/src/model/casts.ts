// Attribute casts — per-field JS normalization on read and driver encoding on
// write (10-database.md#attributes). Declared with `options.casts`.

/** Supported cast targets (Eloquent-aligned, minus custom cast classes). */
export type CastType =
  | "int"
  | "float"
  | "bool"
  | "string"
  | "json"
  | "array"
  | "date"
  | "dateTime"
  | "bigint"
  | "vector";

export type CastMap = Record<string, CastType>;

/** Cast one driver value to its declared JS type. */
export function castValue(type: CastType, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  switch (type) {
    case "int":
      return typeof value === "number"
        ? Math.trunc(value)
        : Number.parseInt(String(value), 10);
    case "float":
      return typeof value === "number"
        ? value
        : Number.parseFloat(String(value));
    case "bigint":
      return typeof value === "bigint" ? value : BigInt(value as string);
    case "bool":
      return typeof value === "boolean"
        ? value
        : value === 1 || value === "1" || value === "true" || value === "t";
    case "string":
      return typeof value === "string" ? value : String(value);
    case "json":
    case "array":
      return typeof value === "string" ? JSON.parse(value) : value;
    case "vector":
      return typeof value === "string" ? JSON.parse(value) : value;
    case "date":
    case "dateTime":
      return value instanceof Date ? value : new Date(value as string);
  }
}

/** Apply read casts in place (called from instance construction). */
export function applyReadCasts(
  casts: CastMap | undefined,
  row: Record<string, unknown>
): void {
  if (casts === undefined) return;
  for (const [field, type] of Object.entries(casts)) {
    if (field in row && row[field] !== undefined) {
      row[field] = castValue(type, row[field]);
    }
  }
}

/** Encode write values for the driver in place (`json`/`array` → JSON text). */
export function applyWriteCasts(
  casts: CastMap | undefined,
  data: Record<string, unknown>
): void {
  if (casts === undefined) return;
  for (const [field, type] of Object.entries(casts)) {
    const value = data[field];
    if (value === undefined || value === null) continue;
    // json/array/vector values bind natively (see `toDriver`); only scalar
    // coercions happen here.
    if (type === "json" || type === "array" || type === "vector")
      data[field] = JSON.stringify(value);
    else if (type === "int" || type === "float")
      data[field] = castValue(type, value);
    else if (type === "bool") data[field] = castValue("bool", value);
  }
}
