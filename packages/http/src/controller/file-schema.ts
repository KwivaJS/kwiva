// File-upload validation helpers for multipart inputs.
//
// `readBody` (engine/body) already decodes `multipart/form-data` into a
// `FormData`, so these helpers cover both halves of upload validation:
// `file`/`files` are valibot schemas for a File (or File[]) value, and
// `formFile`/`formFiles` pull files out of a parsed FormData-shaped body with
// a clear `ValidationError` instead of an opaque `undefined`.
//
// JSON Schema note: a `File` is binary and has no JSON representation, so
// `@valibot/to-json-schema` cannot describe these schemas and OpenAPI export
// of a route using them will fail. Document multipart fields by hand as
// `{ type: "string", format: "binary" }` (`items` for arrays).

import { ValidationError } from "@kwivajs/core";
import * as v from "valibot";

/** Allowlist and limits applied to one uploaded file. */
export interface FileOptions {
  /** Allowed MIME types, exact match (case-insensitive), e.g. `image/png`. */
  mime?: string[];
  /** Maximum size in bytes (inclusive). */
  maxBytes?: number;
  /** Allowed filename extensions, with or without the leading dot. */
  extensions?: string[];
}

/** File constraints plus array bounds for `files()`. */
export interface FilesOptions extends FileOptions {
  /** Minimum number of files (inclusive, default 0). */
  min?: number;
  /** Maximum number of files (inclusive, default unlimited). */
  max?: number;
}

/** Validated file constraints (lists normalized at construction). */
interface FileConstraints {
  mime?: string[];
  maxBytes?: number;
  extensions?: string[];
}

const quote = (value: string): string => JSON.stringify(value);

/** Media type without parameters (`text/plain;charset=utf-8` → text/plain). */
function mimeEssence(type: string): string {
  const [essence] = type.split(";");
  return (essence ?? "").trim().toLowerCase();
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return "";
  return name.slice(dot).toLowerCase();
}

function describeValue(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "string") return `string ${quote(value)}`;
  if (value instanceof File) return `File ${quote(value.name)}`;
  if (Array.isArray(value)) return `array of ${value.length}`;
  return typeof value;
}

function assertLimit(label: string, value: number | undefined): void {
  if (value === undefined) return;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ValidationError(
      `file(): ${label} must be a non-negative integer (received ${value})`
    );
  }
}

function normalizeList(
  label: string,
  values: string[] | undefined,
  normalize: (value: string) => string
): string[] | undefined {
  if (values === undefined) return undefined;
  if (values.length === 0) {
    throw new ValidationError(`file(): ${label} must not be an empty list`);
  }
  return values.map((value) => {
    const normalized = normalize(value.trim());
    if (normalized === "" || normalized === ".") {
      throw new ValidationError(
        `file(): ${label} entries must not be empty (received ${quote(value)})`
      );
    }
    return normalized;
  });
}

function constraintsOf(options: FileOptions): FileConstraints {
  assertLimit("maxBytes", options.maxBytes);
  const constraints: FileConstraints = {};
  if (options.maxBytes !== undefined) constraints.maxBytes = options.maxBytes;
  const mime = normalizeList("mime", options.mime, mimeEssence);
  if (mime !== undefined) constraints.mime = mime;
  const extensions = normalizeList("extensions", options.extensions, (value) =>
    value.startsWith(".") ? value.toLowerCase() : `.${value.toLowerCase()}`
  );
  if (extensions !== undefined) constraints.extensions = extensions;
  return constraints;
}

/** First failed constraint for a File, as a human-readable message. */
function fileFailure(
  value: File,
  constraints: FileConstraints
): string | undefined {
  const { mime, maxBytes, extensions } = constraints;
  if (mime !== undefined && !mime.includes(mimeEssence(value.type))) {
    return `Invalid MIME type: expected one of ${mime
      .map(quote)
      .join(", ")}; received ${quote(value.type)}`;
  }
  if (maxBytes !== undefined && value.size > maxBytes) {
    return `File too large: expected at most ${maxBytes} bytes; received ${value.size} bytes`;
  }
  if (
    extensions !== undefined &&
    !extensions.some((extension) =>
      value.name.toLowerCase().endsWith(extension)
    )
  ) {
    const received = extensionOf(value.name);
    return `Invalid file extension: expected one of ${extensions
      .map(quote)
      .join(", ")}; received ${quote(received === "" ? "(none)" : received)}`;
  }
  return undefined;
}

/** Concrete single-file schema (kept narrow so `files()` can wrap it). */
function singleFile(options: FileOptions) {
  const constraints = constraintsOf(options);
  return v.custom<File>(
    (input) =>
      input instanceof File && fileFailure(input, constraints) === undefined,
    (issue) => {
      const input = issue.input;
      if (!(input instanceof File)) {
        return `Expected a File: received ${describeValue(input)}`;
      }
      return fileFailure(input, constraints) ?? "Invalid file";
    }
  );
}

/** Validate a single `File`: MIME allowlist, byte size, filename extension. */
export function file(options: FileOptions = {}): v.GenericSchema<File> {
  return singleFile(options);
}

/** Validate a `File[]`, each item against the file constraints, plus bounds. */
export function files(options: FilesOptions = {}): v.GenericSchema<File[]> {
  assertLimit("min", options.min);
  assertLimit("max", options.max);
  const min = options.min ?? 0;
  const max = options.max ?? Number.POSITIVE_INFINITY;
  if (min > max) {
    throw new ValidationError(
      `file(): min must not exceed max (received min ${min}, max ${max})`
    );
  }
  return v.pipe(
    v.array(singleFile(options)),
    v.check(
      (values: File[]) => values.length >= min,
      (issue) =>
        `Too few files: expected at least ${min}; received ${issue.input.length}`
    ),
    v.check(
      (values: File[]) => values.length <= max,
      (issue) =>
        `Too many files: expected at most ${max}; received ${issue.input.length}`
    )
  );
}

function recordField(body: unknown, name: string): unknown {
  if (typeof body !== "object" || body === null) return undefined;
  return (body as Record<string, unknown>)[name];
}

function missingFile(name: string): ValidationError {
  return new ValidationError(`Missing file field ${quote(name)}`, {
    fields: { [name]: ["Required"] },
  });
}

function invalidFile(name: string, detail: string): ValidationError {
  return new ValidationError(`Invalid file field ${quote(name)}: ${detail}`, {
    fields: { [name]: [detail] },
  });
}

/** Read exactly one `File` from a parsed FormData-shaped body. */
export function formFile(body: unknown, name: string): File {
  if (body instanceof FormData) {
    const entries = body.getAll(name);
    if (entries.length === 0) throw missingFile(name);
    if (entries.length > 1) {
      throw invalidFile(
        name,
        `expected a single File; received ${entries.length} entries (use formFiles)`
      );
    }
    const entry = entries[0];
    if (!(entry instanceof File)) {
      throw invalidFile(
        name,
        `expected a File; received ${describeValue(entry)}`
      );
    }
    return entry;
  }
  const value = recordField(body, name);
  if (value === undefined || value === null) throw missingFile(name);
  if (Array.isArray(value)) {
    throw invalidFile(
      name,
      `expected a single File; received array of ${value.length} (use formFiles)`
    );
  }
  if (!(value instanceof File)) {
    throw invalidFile(
      name,
      `expected a File; received ${describeValue(value)}`
    );
  }
  return value;
}

/** Read one or more `File`s (repeated fields included) from a parsed body. */
export function formFiles(body: unknown, name: string): File[] {
  const raw =
    body instanceof FormData ? body.getAll(name) : recordField(body, name);
  if (raw === undefined || raw === null) throw missingFile(name);
  const values = Array.isArray(raw) ? raw : [raw];
  if (values.length === 0) throw missingFile(name);
  const files: File[] = [];
  for (const [index, value] of values.entries()) {
    if (value instanceof File) {
      files.push(value);
    } else {
      throw invalidFile(
        name,
        `expected a File at index ${index}; received ${describeValue(value)}`
      );
    }
  }
  return files;
}
