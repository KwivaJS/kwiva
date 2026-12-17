// Pure form-field helpers for the generated resource forms: field selection,
// value coercion and error flattening. Rendering lives in `resource-form.tsx`.

export interface FormField {
  readonly name: string;
  readonly kind: string;
  readonly nullable: boolean;
  readonly primaryKey: boolean;
  readonly hasDefault: boolean;
  readonly enumValues?: readonly string[];
}

const SYSTEM_FIELDS = new Set([
  "id",
  "createdAt",
  "updatedAt",
  "deletedAt",
  "createdBy",
  "updatedBy",
]);

/** Editable fields: no primary key, system columns, or tenant column. */
export function formFieldsOf(
  fields: readonly FormField[],
  tenantField?: string
): FormField[] {
  return fields.filter(
    (field) =>
      !field.primaryKey &&
      !SYSTEM_FIELDS.has(field.name) &&
      field.name !== tenantField
  );
}

/** Convert a form value back to the JSON body type the IR expects. */
export function coerceFieldValue(kind: string, raw: string | boolean): unknown {
  if (typeof raw === "boolean") return raw;
  if (kind === "boolean") return raw === "true";
  if (kind === "json") return raw.trim() === "" ? null : JSON.parse(raw);
  if (kind === "integer" || kind === "bigint") {
    if (raw.trim() === "") return null;
    const value = Number.parseInt(raw, 10);
    if (Number.isNaN(value)) throw new TypeError("expected an integer");
    return value;
  }
  if (kind === "float") {
    if (raw.trim() === "") return null;
    const value = Number(raw);
    if (Number.isNaN(value)) throw new TypeError("expected a number");
    return value;
  }
  return raw;
}

export function humanize(name: string): string {
  return name
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^\w/, (char) => char.toUpperCase());
}

/** Seed a control from a record value (dates normalize to input formats). */
export function initialValueOf(field: FormField, value: unknown): unknown {
  if (field.kind === "boolean") return value === true;
  if (value === null || value === undefined) return "";
  if (field.kind === "json") {
    return typeof value === "string" ? value : JSON.stringify(value, null, 2);
  }
  if (field.kind === "dateTime") {
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 16);
  }
  if (field.kind === "date") return String(value).slice(0, 10);
  return String(value);
}

export function messageOf(cause: unknown): string {
  const shape = cause as {
    message?: unknown;
    fields?: Record<string, unknown>;
  };
  const fields = shape?.fields;
  if (fields !== undefined) {
    const parts = Object.entries(fields).map(([key, value]) => {
      const text = Array.isArray(value) ? value.join(", ") : String(value);
      return `${key}: ${text}`;
    });
    if (parts.length > 0) return parts.join("; ");
  }
  return typeof shape?.message === "string" ? shape.message : "Save failed.";
}

export function bodyOf(
  fields: readonly FormField[],
  values: Record<string, unknown>
): Record<string, unknown> {
  return Object.fromEntries(
    fields.map((field) => [
      field.name,
      coerceFieldValue(field.kind, values[field.name] as string | boolean),
    ])
  );
}
